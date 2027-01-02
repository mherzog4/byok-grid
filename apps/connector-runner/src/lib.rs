use anyhow::{Context, Result, anyhow, bail};
use ed25519_dalek::{Signature, VerifyingKey};
use hmac::{Hmac, Mac};
use http::HeaderMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::borrow::Cow;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use wasmtime::{Config, Engine, Instance, Module, Store, StoreLimits, StoreLimitsBuilder};

pub const SANDBOX_PROTOCOL_VERSION: &str = "1.1";
pub const LEGACY_SANDBOX_PROTOCOL_VERSION: &str = "1.0";
pub const MAX_INVOCATION_BYTES: usize = 1_048_576;
pub const MAX_RESULT_BYTES: usize = 1_048_576;
pub const REGISTRY_SIGNATURE_CONTEXT: &[u8] = b"BYOK_GRID_CONNECTOR_REGISTRY_V1\0";
// Keep untrusted JSON shallow enough for bounded validation and serde's recursive descent.
const MAX_INVOCATION_JSON_DEPTH: usize = 32;
// Preserve the existing 256 KiB editable-cell contract while bounding allocation fan-out.
const MAX_INVOCATION_ARRAY_ENTRIES: usize = 131_072;
const MAX_INVOCATION_OBJECT_ENTRIES: usize = 65_536;
const MAX_INVOCATION_VALUE_NODES: usize = 262_144;
const MAX_HTTP_CONTINUATION_STATE_BYTES: usize = 256 * 1_024;
// The ABI needs one indirect-call table, not an unbounded host allocation.
const MAX_TABLE_ELEMENTS: usize = 10_000;
// continuation + response + bodyBase64 + headers + status.
const HTTP_CONTINUATION_OVERHEAD_NODES: usize = 5;

#[derive(Clone, Debug)]
pub struct RegistryTrustPolicy {
    pub allow_unsigned: bool,
    pub public_keys: HashMap<String, [u8; 32]>,
    pub signature_path: Option<PathBuf>,
}

impl RegistryTrustPolicy {
    pub fn from_json(
        raw_public_keys: &str,
        allow_unsigned: bool,
        signature_path: Option<PathBuf>,
    ) -> Result<Self> {
        let encoded_keys: HashMap<String, String> = serde_json::from_str(raw_public_keys)
            .context("connector trust keys are invalid JSON")?;
        if encoded_keys.len() > 32 {
            bail!("at most 32 connector publisher keys can be trusted");
        }
        let mut public_keys = HashMap::with_capacity(encoded_keys.len());
        for (key_id, encoded_key) in encoded_keys {
            if !valid_identifier(&key_id) {
                bail!("connector trust keys contain an invalid key ID");
            }
            let public_key = decode_lower_hex::<32>(&encoded_key)
                .context("connector trust keys contain an invalid public key")?;
            VerifyingKey::from_bytes(&public_key)
                .context("connector trust keys contain an invalid Ed25519 public key")?;
            public_keys.insert(key_id, public_key);
        }
        Ok(Self {
            allow_unsigned,
            public_keys,
            signature_path,
        })
    }
}

#[derive(Clone, Debug)]
pub struct RunnerLimits {
    pub fuel: u64,
    pub memory_bytes: usize,
}

impl Default for RunnerLimits {
    fn default() -> Self {
        Self {
            fuel: 10_000_000,
            memory_bytes: 16 * 1_048_576,
        }
    }
}

#[derive(Clone)]
pub struct ConnectorRunner {
    engine: Engine,
    limits: RunnerLimits,
    modules: Arc<HashMap<ConnectorKey, InstalledModule>>,
    registry_sha256: Option<Arc<String>>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RegistryFile {
    pub connectors: Vec<RegistryEntry>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryEntry {
    pub artifact: RegistryArtifact,
    #[serde(default = "default_catalog")]
    pub catalog: bool,
    pub manifest: RegistryManifestIdentity,
}

fn default_catalog() -> bool {
    true
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RegistryArtifact {
    pub path: PathBuf,
    pub sha256: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryManifestIdentity {
    pub id: String,
    pub version: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RegistrySignatureFile {
    signatures: Vec<RegistrySignatureEntry>,
    version: u8,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct RegistrySignatureEntry {
    key_id: String,
    signature: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct InvocationEnvelope {
    action_id: String,
    connector_id: String,
    connector_version: String,
    continuation: Value,
    credential: Value,
    expected_artifact_sha256: String,
    expected_publisher_key_ids: Vec<String>,
    expected_registry_sha256: Option<String>,
    input: Value,
    protocol_version: String,
    run_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LegacyGuestInvocation<'a> {
    action_id: &'a str,
    connector_id: &'a str,
    connector_version: &'a str,
    continuation: &'a Value,
    credential: &'a Value,
    input: &'a Value,
    protocol_version: &'a str,
    run_id: &'a str,
}

#[derive(Clone, Debug, Eq, Hash, PartialEq)]
struct ConnectorKey {
    id: String,
    version: String,
}

struct InstalledModule {
    artifact_sha256: String,
    module: Module,
    publisher_key_ids: Arc<Vec<String>>,
    registry_sha256: Option<Arc<String>>,
}

struct StoreData {
    limits: StoreLimits,
}

impl ConnectorRunner {
    pub fn from_registry_path(
        path: impl AsRef<Path>,
        limits: RunnerLimits,
        trust_policy: &RegistryTrustPolicy,
    ) -> Result<Self> {
        let path = path.as_ref();
        let bytes = fs::read(path)
            .with_context(|| format!("could not read connector registry {}", path.display()))?;
        let publisher_key_ids = verify_registry_signature(path, &bytes, trust_policy)?;
        let registry: RegistryFile = serde_json::from_slice(&bytes)
            .with_context(|| format!("invalid connector registry {}", path.display()))?;
        let base = path.parent().unwrap_or_else(|| Path::new("."));
        Self::from_registry_with_identity(
            base,
            registry,
            limits,
            Some(hex::encode(Sha256::digest(&bytes))),
            publisher_key_ids,
        )
    }

    pub fn from_registry(
        base: impl AsRef<Path>,
        registry: RegistryFile,
        limits: RunnerLimits,
    ) -> Result<Self> {
        Self::from_registry_with_identity(base, registry, limits, None, Vec::new())
    }

    fn from_registry_with_identity(
        base: impl AsRef<Path>,
        registry: RegistryFile,
        limits: RunnerLimits,
        registry_sha256: Option<String>,
        publisher_key_ids: Vec<String>,
    ) -> Result<Self> {
        validate_limits(&limits)?;
        let mut config = Config::new();
        config.consume_fuel(true);
        config.wasm_multi_memory(false);
        let engine = Engine::new(&config)?;
        let mut modules = HashMap::new();
        let registry_sha256 = registry_sha256.map(Arc::new);

        for entry in registry.connectors {
            validate_registry_entry(&entry)?;
            let artifact_path = base.as_ref().join(&entry.artifact.path);
            let artifact = fs::read(&artifact_path).with_context(|| {
                format!(
                    "could not read connector artifact {}",
                    artifact_path.display()
                )
            })?;
            let actual_digest = hex::encode(Sha256::digest(&artifact));
            if actual_digest != entry.artifact.sha256 {
                bail!(
                    "connector artifact digest mismatch for {}@{}",
                    entry.manifest.id,
                    entry.manifest.version
                );
            }
            let wasm = wat::parse_bytes(&artifact).with_context(|| {
                format!("invalid WebAssembly artifact {}", artifact_path.display())
            })?;
            let module = Module::new(&engine, &wasm)?;
            if module.imports().next().is_some() {
                bail!(
                    "connector {}@{} imports host capabilities",
                    entry.manifest.id,
                    entry.manifest.version
                );
            }
            let key = ConnectorKey {
                id: entry.manifest.id,
                version: entry.manifest.version,
            };
            let installed = InstalledModule {
                artifact_sha256: entry.artifact.sha256,
                module,
                publisher_key_ids: Arc::new(publisher_key_ids.clone()),
                registry_sha256: registry_sha256.clone(),
            };
            if modules.insert(key, installed).is_some() {
                bail!("connector registry repeats an ID and version");
            }
        }
        if modules.is_empty() {
            bail!("connector registry must contain at least one artifact");
        }
        Ok(Self {
            engine,
            limits,
            modules: Arc::new(modules),
            registry_sha256,
        })
    }

    pub fn registry_sha256(&self) -> Option<&str> {
        self.registry_sha256.as_deref().map(String::as_str)
    }

    pub fn execute(&self, request: &[u8]) -> Result<Vec<u8>> {
        if request.len() > MAX_INVOCATION_BYTES {
            bail!("connector invocation exceeds the input limit");
        }
        validate_invocation_json_structure(request)?;
        let mut deserializer = serde_json::Deserializer::from_slice(request);
        let invocation = InvocationEnvelope::deserialize(&mut deserializer)
            .context("connector invocation is invalid JSON")?;
        deserializer
            .end()
            .context("connector invocation is invalid JSON")?;
        validate_invocation(&invocation)?;
        let key = ConnectorKey {
            id: invocation.connector_id.clone(),
            version: invocation.connector_version.clone(),
        };
        let installed = self
            .modules
            .get(&key)
            .ok_or_else(|| anyhow!("connector artifact is not installed"))?;
        validate_expected_identity(&invocation, installed)?;
        let guest_request = guest_invocation_bytes(&invocation, request)?;
        let store_limits = StoreLimitsBuilder::new()
            .memory_size(self.limits.memory_bytes)
            .instances(1)
            .memories(1)
            .tables(1)
            .table_elements(MAX_TABLE_ELEMENTS)
            .build();
        let mut store = Store::new(
            &self.engine,
            StoreData {
                limits: store_limits,
            },
        );
        store.limiter(|data| &mut data.limits);
        store.set_fuel(self.limits.fuel)?;
        let instance = Instance::new(&mut store, &installed.module, &[])?;
        let memory = instance
            .get_memory(&mut store, "memory")
            .ok_or_else(|| anyhow!("connector must export memory"))?;
        let allocate = instance
            .get_typed_func::<i32, i32>(&mut store, "alloc")
            .map_err(|error| anyhow!("connector must export alloc(i32) -> i32: {error}"))?;
        let execute = instance
            .get_typed_func::<(i32, i32), i64>(&mut store, "execute")
            .map_err(|error| anyhow!("connector must export execute(i32, i32) -> i64: {error}"))?;
        let input_length = i32::try_from(guest_request.len()).context("invocation is too large")?;
        let input_pointer = allocate.call(&mut store, input_length)?;
        if input_pointer < 0 {
            bail!("connector returned an invalid allocation");
        }
        memory.write(&mut store, input_pointer as usize, &guest_request)?;
        let packed = execute.call(&mut store, (input_pointer, input_length))? as u64;
        let output_pointer = usize::try_from(packed >> 32)?;
        let output_length = usize::try_from(packed & u64::from(u32::MAX))?;
        if output_length > MAX_RESULT_BYTES {
            bail!("connector result exceeds the output limit");
        }
        let mut output = vec![0; output_length];
        memory.read(&store, output_pointer, &mut output)?;
        validate_result(&output, &invocation)?;
        Ok(output)
    }
}

fn verify_registry_signature(
    registry_path: &Path,
    registry_bytes: &[u8],
    trust_policy: &RegistryTrustPolicy,
) -> Result<Vec<String>> {
    if trust_policy.public_keys.is_empty() {
        if trust_policy.allow_unsigned {
            return Ok(Vec::new());
        }
        bail!("a connector registry requires at least one trusted publisher key");
    }
    let signature_path = trust_policy
        .signature_path
        .clone()
        .unwrap_or_else(|| appended_signature_path(registry_path));
    let signature_bytes =
        fs::read(&signature_path).context("the connector registry signature file is invalid")?;
    let signature_file: RegistrySignatureFile = serde_json::from_slice(&signature_bytes)
        .context("the connector registry signature file is invalid")?;
    if signature_file.version != 1
        || signature_file.signatures.is_empty()
        || signature_file.signatures.len() > 32
    {
        bail!("the connector registry signature file is invalid");
    }
    let mut key_ids = HashSet::with_capacity(signature_file.signatures.len());
    let mut signed_bytes =
        Vec::with_capacity(REGISTRY_SIGNATURE_CONTEXT.len() + registry_bytes.len());
    signed_bytes.extend_from_slice(REGISTRY_SIGNATURE_CONTEXT);
    signed_bytes.extend_from_slice(registry_bytes);
    let mut valid_publisher_key_ids = Vec::new();
    for entry in signature_file.signatures {
        if !valid_identifier(&entry.key_id) || !key_ids.insert(entry.key_id.clone()) {
            bail!("the connector registry signature file is invalid");
        }
        let signature = decode_lower_hex::<64>(&entry.signature)
            .context("the connector registry signature file is invalid")?;
        let Some(public_key) = trust_policy.public_keys.get(&entry.key_id) else {
            continue;
        };
        let verifying_key = VerifyingKey::from_bytes(public_key)
            .context("the connector registry trust policy is invalid")?;
        if verifying_key
            .verify_strict(&signed_bytes, &Signature::from_bytes(&signature))
            .is_ok()
        {
            valid_publisher_key_ids.push(entry.key_id);
        }
    }
    if valid_publisher_key_ids.is_empty() {
        bail!("the connector registry has no valid signature from a trusted publisher");
    }
    valid_publisher_key_ids.sort();
    Ok(valid_publisher_key_ids)
}

fn appended_signature_path(registry_path: &Path) -> PathBuf {
    let mut value = registry_path.as_os_str().to_os_string();
    value.push(".sig.json");
    PathBuf::from(value)
}

fn decode_lower_hex<const N: usize>(value: &str) -> Result<[u8; N]> {
    if value.len() != N * 2
        || value != value.to_ascii_lowercase()
        || !value.bytes().all(|byte| byte.is_ascii_hexdigit())
    {
        bail!("value is not canonical lowercase hex");
    }
    hex::decode(value)?
        .try_into()
        .map_err(|_| anyhow!("value has the wrong byte length"))
}

pub fn sign_request(secret: &[u8], timestamp: i64, body: &[u8]) -> String {
    let mut mac = Hmac::<Sha256>::new_from_slice(secret).expect("HMAC accepts any key length");
    mac.update(b"v1:");
    mac.update(timestamp.to_string().as_bytes());
    mac.update(b":");
    mac.update(body);
    hex::encode(mac.finalize().into_bytes())
}

pub fn verify_request_signature(
    secret: &[u8],
    headers: &HeaderMap,
    body: &[u8],
    now: i64,
) -> Result<()> {
    let timestamp = headers
        .get("x-byok-table-timestamp")
        .or_else(|| headers.get("x-byok-grid-timestamp"))
        .context("missing request timestamp")?
        .to_str()?
        .parse::<i64>()
        .context("invalid request timestamp")?;
    if now.abs_diff(timestamp) > 60 {
        bail!("request timestamp is outside the allowed window");
    }
    let signature = headers
        .get("x-byok-table-signature")
        .or_else(|| headers.get("x-byok-grid-signature"))
        .context("missing request signature")?
        .to_str()?;
    let signature = hex::decode(signature).context("invalid request signature")?;
    let mut mac = Hmac::<Sha256>::new_from_slice(secret)?;
    mac.update(b"v1:");
    mac.update(timestamp.to_string().as_bytes());
    mac.update(b":");
    mac.update(body);
    mac.verify_slice(&signature)
        .map_err(|_| anyhow!("invalid request signature"))
}

pub fn unix_timestamp() -> Result<i64> {
    Ok(i64::try_from(
        SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs(),
    )?)
}

fn validate_limits(limits: &RunnerLimits) -> Result<()> {
    if limits.fuel < 10_000 || limits.fuel > 1_000_000_000 {
        bail!("connector fuel limit is outside the supported range");
    }
    if limits.memory_bytes < 1_048_576 || limits.memory_bytes > 256 * 1_048_576 {
        bail!("connector memory limit is outside the supported range");
    }
    Ok(())
}

fn validate_registry_entry(entry: &RegistryEntry) -> Result<()> {
    if entry.artifact.path.as_os_str().is_empty()
        || entry
            .artifact
            .path
            .components()
            .any(|component| !matches!(component, Component::CurDir | Component::Normal(_)))
    {
        bail!("connector artifact path must stay inside the registry directory");
    }
    if !valid_identifier(&entry.manifest.id) {
        bail!("connector registry contains an invalid ID");
    }
    if !valid_semantic_version(&entry.manifest.version) {
        bail!("connector registry contains an invalid version");
    }
    if entry.artifact.sha256.len() != 64
        || !entry
            .artifact
            .sha256
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit())
        || entry.artifact.sha256 != entry.artifact.sha256.to_ascii_lowercase()
    {
        bail!("connector registry contains an invalid artifact digest");
    }
    Ok(())
}

fn validate_expected_identity(
    invocation: &InvocationEnvelope,
    installed: &InstalledModule,
) -> Result<()> {
    if invocation.expected_artifact_sha256 != installed.artifact_sha256
        || invocation.expected_registry_sha256.as_deref()
            != installed
                .registry_sha256
                .as_deref()
                .map(|value| value.as_str())
        || invocation.expected_publisher_key_ids.as_slice()
            != installed.publisher_key_ids.as_slice()
    {
        bail!("connector invocation does not match the installed registry identity");
    }
    Ok(())
}

fn guest_invocation_bytes<'a>(
    invocation: &'a InvocationEnvelope,
    host_request: &'a [u8],
) -> Result<Cow<'a, [u8]>> {
    if invocation.protocol_version != LEGACY_SANDBOX_PROTOCOL_VERSION {
        return Ok(Cow::Borrowed(host_request));
    }
    Ok(Cow::Owned(serde_json::to_vec(&LegacyGuestInvocation {
        action_id: &invocation.action_id,
        connector_id: &invocation.connector_id,
        connector_version: &invocation.connector_version,
        continuation: &invocation.continuation,
        credential: &invocation.credential,
        input: &invocation.input,
        protocol_version: &invocation.protocol_version,
        run_id: &invocation.run_id,
    })?))
}

fn validate_invocation_json_structure(request: &[u8]) -> Result<()> {
    std::str::from_utf8(request).context("connector invocation is invalid JSON")?;
    JsonStructureScanner::new(request).scan_invocation()
}

struct JsonStructureScanner<'a> {
    bytes: &'a [u8],
    index: usize,
}

impl<'a> JsonStructureScanner<'a> {
    fn new(bytes: &'a [u8]) -> Self {
        Self { bytes, index: 0 }
    }

    fn scan_invocation(mut self) -> Result<()> {
        self.skip_whitespace();
        self.expect(b'{')?;
        self.skip_whitespace();
        if self.consume(b'}') {
            self.finish()?;
            return Ok(());
        }

        let mut entries = 0;
        loop {
            self.scan_string()?;
            entries += 1;
            if entries > MAX_INVOCATION_OBJECT_ENTRIES {
                bail!("connector invocation is too complex");
            }
            self.skip_whitespace();
            self.expect(b':')?;
            self.skip_whitespace();
            self.scan_value(1, &mut 0)?;
            self.skip_whitespace();
            if self.consume(b'}') {
                self.finish()?;
                return Ok(());
            }
            self.expect(b',')?;
            self.skip_whitespace();
        }
    }

    fn scan_value(&mut self, depth: usize, nodes: &mut usize) -> Result<()> {
        if depth > MAX_INVOCATION_JSON_DEPTH - 1 {
            bail!("connector invocation exceeds the JSON nesting depth limit");
        }
        *nodes = nodes
            .checked_add(1)
            .context("connector invocation is too complex")?;
        if *nodes > MAX_INVOCATION_VALUE_NODES {
            bail!("connector invocation is too complex");
        }

        match self.peek() {
            Some(b'"') => self.scan_string(),
            Some(b'{') => self.scan_object(depth, nodes),
            Some(b'[') => self.scan_array(depth, nodes),
            Some(b't') => self.scan_literal(b"true"),
            Some(b'f') => self.scan_literal(b"false"),
            Some(b'n') => self.scan_literal(b"null"),
            Some(b'-' | b'0'..=b'9') => self.scan_number(),
            _ => bail!("connector invocation is invalid JSON"),
        }
    }

    fn scan_array(&mut self, depth: usize, nodes: &mut usize) -> Result<()> {
        self.expect(b'[')?;
        self.skip_whitespace();
        if self.consume(b']') {
            return Ok(());
        }

        let mut entries = 0;
        loop {
            entries += 1;
            if entries > MAX_INVOCATION_ARRAY_ENTRIES {
                bail!("connector invocation is too complex");
            }
            self.scan_value(depth + 1, nodes)?;
            self.skip_whitespace();
            if self.consume(b']') {
                return Ok(());
            }
            self.expect(b',')?;
            self.skip_whitespace();
        }
    }

    fn scan_object(&mut self, depth: usize, nodes: &mut usize) -> Result<()> {
        self.expect(b'{')?;
        self.skip_whitespace();
        if self.consume(b'}') {
            return Ok(());
        }

        let mut entries = 0;
        loop {
            self.scan_string()?;
            entries += 1;
            if entries > MAX_INVOCATION_OBJECT_ENTRIES {
                bail!("connector invocation is too complex");
            }
            self.skip_whitespace();
            self.expect(b':')?;
            self.skip_whitespace();
            self.scan_value(depth + 1, nodes)?;
            self.skip_whitespace();
            if self.consume(b'}') {
                return Ok(());
            }
            self.expect(b',')?;
            self.skip_whitespace();
        }
    }

    fn scan_string(&mut self) -> Result<()> {
        self.expect(b'"')?;
        loop {
            match self.peek() {
                Some(b'"') => {
                    self.index += 1;
                    return Ok(());
                }
                Some(b'\\') => {
                    self.index += 1;
                    match self.next() {
                        Some(b'u') => {
                            for _ in 0..4 {
                                if !self.next().is_some_and(|byte| byte.is_ascii_hexdigit()) {
                                    bail!("connector invocation is invalid JSON");
                                }
                            }
                        }
                        Some(b'"' | b'\\' | b'/' | b'b' | b'f' | b'n' | b'r' | b't') => {}
                        _ => bail!("connector invocation is invalid JSON"),
                    }
                }
                Some(0..=0x1f) | None => bail!("connector invocation is invalid JSON"),
                Some(_) => self.index += 1,
            }
        }
    }

    fn scan_literal(&mut self, literal: &[u8]) -> Result<()> {
        if self.bytes.get(self.index..self.index + literal.len()) != Some(literal) {
            bail!("connector invocation is invalid JSON");
        }
        self.index += literal.len();
        Ok(())
    }

    fn scan_number(&mut self) -> Result<()> {
        self.consume(b'-');
        match self.next() {
            Some(b'0') => {
                if self.peek().is_some_and(|byte| byte.is_ascii_digit()) {
                    bail!("connector invocation is invalid JSON");
                }
            }
            Some(b'1'..=b'9') => {
                while self.peek().is_some_and(|byte| byte.is_ascii_digit()) {
                    self.index += 1;
                }
            }
            _ => bail!("connector invocation is invalid JSON"),
        }
        if self.consume(b'.') {
            if !self.peek().is_some_and(|byte| byte.is_ascii_digit()) {
                bail!("connector invocation is invalid JSON");
            }
            while self.peek().is_some_and(|byte| byte.is_ascii_digit()) {
                self.index += 1;
            }
        }
        if self.peek().is_some_and(|byte| matches!(byte, b'e' | b'E')) {
            self.index += 1;
            if self.peek().is_some_and(|byte| matches!(byte, b'+' | b'-')) {
                self.index += 1;
            }
            if !self.peek().is_some_and(|byte| byte.is_ascii_digit()) {
                bail!("connector invocation is invalid JSON");
            }
            while self.peek().is_some_and(|byte| byte.is_ascii_digit()) {
                self.index += 1;
            }
        }
        Ok(())
    }

    fn finish(&mut self) -> Result<()> {
        self.skip_whitespace();
        if self.index != self.bytes.len() {
            bail!("connector invocation is invalid JSON");
        }
        Ok(())
    }

    fn skip_whitespace(&mut self) {
        while self
            .peek()
            .is_some_and(|byte| matches!(byte, b' ' | b'\n' | b'\r' | b'\t'))
        {
            self.index += 1;
        }
    }

    fn expect(&mut self, expected: u8) -> Result<()> {
        if !self.consume(expected) {
            bail!("connector invocation is invalid JSON");
        }
        Ok(())
    }

    fn consume(&mut self, expected: u8) -> bool {
        if self.peek() == Some(expected) {
            self.index += 1;
            true
        } else {
            false
        }
    }

    fn next(&mut self) -> Option<u8> {
        let byte = self.peek()?;
        self.index += 1;
        Some(byte)
    }

    fn peek(&self) -> Option<u8> {
        self.bytes.get(self.index).copied()
    }
}

fn validate_invocation(invocation: &InvocationEnvelope) -> Result<()> {
    if invocation.protocol_version != SANDBOX_PROTOCOL_VERSION
        && invocation.protocol_version != LEGACY_SANDBOX_PROTOCOL_VERSION
    {
        bail!("unsupported connector sandbox protocol");
    }
    if !valid_identifier(&invocation.connector_id)
        || !valid_identifier(&invocation.action_id)
        || !valid_semantic_version(&invocation.connector_version)
    {
        bail!("connector invocation contains an invalid identifier");
    }
    if !valid_uuid(&invocation.run_id) {
        bail!("connector invocation contains an invalid run ID");
    }
    if decode_lower_hex::<32>(&invocation.expected_artifact_sha256).is_err()
        || invocation
            .expected_registry_sha256
            .as_deref()
            .is_some_and(|digest| decode_lower_hex::<32>(digest).is_err())
        || invocation.expected_publisher_key_ids.len() > 32
        || invocation
            .expected_publisher_key_ids
            .windows(2)
            .any(|pair| pair[0] >= pair[1])
        || invocation
            .expected_publisher_key_ids
            .iter()
            .any(|key_id| !valid_identifier(key_id))
    {
        bail!("connector invocation contains an invalid expected identity");
    }
    if !invocation.credential.is_object()
        || !(invocation.continuation.is_null() || invocation.continuation.is_object())
    {
        bail!("connector invocation contains invalid capability data");
    }
    for value in [
        &invocation.input,
        &invocation.credential,
        &invocation.continuation,
    ] {
        validate_invocation_value_complexity(
            value,
            MAX_INVOCATION_JSON_DEPTH - 1,
            MAX_INVOCATION_VALUE_NODES,
        )?;
    }
    Ok(())
}

fn validate_invocation_value_complexity(
    value: &Value,
    max_depth: usize,
    max_nodes: usize,
) -> Result<()> {
    fn visit(
        value: &Value,
        depth: usize,
        max_depth: usize,
        max_nodes: usize,
        nodes: &mut usize,
    ) -> Result<()> {
        if depth > max_depth {
            bail!("connector invocation is too complex");
        }
        *nodes = nodes
            .checked_add(1)
            .context("connector invocation is too complex")?;
        if *nodes > max_nodes {
            bail!("connector invocation is too complex");
        }
        match value {
            Value::Array(values) => {
                if values.len() > MAX_INVOCATION_ARRAY_ENTRIES {
                    bail!("connector invocation is too complex");
                }
                for value in values {
                    visit(value, depth + 1, max_depth, max_nodes, nodes)?;
                }
            }
            Value::Object(values) => {
                if values.len() > MAX_INVOCATION_OBJECT_ENTRIES {
                    bail!("connector invocation is too complex");
                }
                for value in values.values() {
                    visit(value, depth + 1, max_depth, max_nodes, nodes)?;
                }
            }
            _ => {}
        }
        Ok(())
    }

    visit(value, 1, max_depth, max_nodes, &mut 0)
}

fn validate_result(output: &[u8], invocation: &InvocationEnvelope) -> Result<()> {
    let result: Value =
        serde_json::from_slice(output).context("connector returned invalid JSON")?;
    let object = result
        .as_object()
        .context("connector result must be an object")?;
    if object.len() != 2
        || object.get("protocolVersion").and_then(Value::as_str)
            != Some(invocation.protocol_version.as_str())
    {
        bail!("connector result has an invalid protocol envelope");
    }
    let step = object
        .get("step")
        .and_then(Value::as_object)
        .context("connector result must contain a step")?;
    match step.get("kind").and_then(Value::as_str) {
        Some("complete") if step.len() == 2 && step.contains_key("output") => Ok(()),
        Some("failure")
            if step.len() == 4
                && step
                    .get("message")
                    .and_then(Value::as_str)
                    .is_some_and(|message| !message.is_empty() && message.len() <= 2_048)
                && step.get("retryable").is_some_and(Value::is_boolean)
                && step
                    .get("code")
                    .and_then(Value::as_str)
                    .is_some_and(|code| {
                        [
                            "authentication",
                            "invalid_input",
                            "policy",
                            "rate_limited",
                            "response_too_large",
                            "transient",
                            "upstream",
                        ]
                        .contains(&code)
                            || (invocation.protocol_version == SANDBOX_PROTOCOL_VERSION
                                && code == "unknown")
                    }) =>
        {
            Ok(())
        }
        Some("http_request") => validate_http_step(step, invocation),
        _ => bail!("connector returned an invalid step"),
    }
}

fn validate_http_step(
    step: &serde_json::Map<String, Value>,
    invocation: &InvocationEnvelope,
) -> Result<()> {
    if step.len() != 3 || !step.contains_key("state") {
        bail!("connector returned an invalid HTTP step");
    }
    let request = step
        .get("request")
        .and_then(Value::as_object)
        .context("connector HTTP step must contain a request")?;
    if request.len() != 4 {
        bail!("connector HTTP request has unknown fields");
    }
    let url = request
        .get("url")
        .and_then(Value::as_str)
        .context("connector HTTP request must contain a URL")?;
    if !url.starts_with("https://") || url.len() > 8_192 {
        bail!("connector HTTP request URL is not allowed");
    }
    let method = request
        .get("method")
        .and_then(Value::as_str)
        .context("connector HTTP request must contain a method")?;
    if !["DELETE", "GET", "PATCH", "POST", "PUT"].contains(&method) {
        bail!("connector HTTP request method is not allowed");
    }
    let headers = request
        .get("headers")
        .and_then(Value::as_object)
        .context("connector HTTP request headers must be an object")?;
    if headers.len() > 128
        || headers.iter().any(|(name, value)| {
            name.is_empty()
                || name.len() > 256
                || value.as_str().is_none_or(|value| value.len() > 8_192)
        })
        || !(request.get("bodyBase64").is_some_and(Value::is_null)
            || request
                .get("bodyBase64")
                .and_then(Value::as_str)
                .is_some_and(|body| body.len() <= 1_500_000))
    {
        bail!("connector HTTP request has an invalid body or headers");
    }
    validate_http_continuation(invocation, &step["state"])
}

fn validate_http_continuation(invocation: &InvocationEnvelope, state: &Value) -> Result<()> {
    validate_invocation_value_complexity(
        state,
        MAX_INVOCATION_JSON_DEPTH - 2,
        MAX_INVOCATION_VALUE_NODES - HTTP_CONTINUATION_OVERHEAD_NODES,
    )?;
    if serde_json::to_vec(state)?.len() > MAX_HTTP_CONTINUATION_STATE_BYTES {
        bail!("connector HTTP continuation state exceeds the JSON byte limit");
    }

    let mut next_invocation = invocation.clone();
    next_invocation.continuation = serde_json::json!({
        "response": {"bodyBase64": "", "headers": {}, "status": 100},
        "state": state,
    });
    if serde_json::to_vec(&next_invocation)?.len() > MAX_INVOCATION_BYTES {
        bail!("connector HTTP continuation cannot fit in the next invocation");
    }
    Ok(())
}

fn valid_identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && value.as_bytes()[0].is_ascii_lowercase()
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || b"_-".contains(&byte))
}

fn valid_semantic_version(value: &str) -> bool {
    let core = value.split_once('-').map_or(value, |(core, _)| core);
    let parts: Vec<&str> = core.split('.').collect();
    parts.len() == 3
        && parts.iter().all(|part| {
            !part.is_empty()
                && (part == &"0" || !part.starts_with('0'))
                && part.bytes().all(|byte| byte.is_ascii_digit())
        })
}

fn valid_uuid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(index, byte)| match index {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => byte.is_ascii_hexdigit(),
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use http::HeaderValue;
    use tempfile::TempDir;

    #[test]
    fn executes_a_capability_free_digest_pinned_module() {
        let output = r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":{"value":"sandboxed"}}}"#;
        let fixture = fixture_module(output, "reference", "1.0.0");
        let request = invocation_bytes("reference", "lookup", &fixture.artifact_sha256, None, &[]);
        let runner = ConnectorRunner::from_registry(
            fixture.directory.path(),
            fixture.registry,
            RunnerLimits::default(),
        )
        .unwrap();
        let result = runner.execute(&request).unwrap();
        assert_eq!(String::from_utf8(result).unwrap(), output);
    }

    #[test]
    fn legacy_guests_receive_the_historical_strict_payload() {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields, rename_all = "camelCase")]
        struct StrictLegacyGuestInvocation {
            action_id: String,
            connector_id: String,
            connector_version: String,
            continuation: Value,
            credential: Value,
            input: Value,
            protocol_version: String,
            run_id: String,
        }

        let request = invocation_bytes("reference", "lookup", &"a".repeat(64), None, &[]);
        let invocation: InvocationEnvelope = serde_json::from_slice(&request).unwrap();
        let guest_request = guest_invocation_bytes(&invocation, &request).unwrap();
        let strict: StrictLegacyGuestInvocation = serde_json::from_slice(&guest_request).unwrap();

        assert_eq!(strict.action_id, "lookup");
        assert_eq!(strict.connector_id, "reference");
        assert_eq!(strict.connector_version, "1.0.0");
        assert!(strict.continuation.is_null());
        assert_eq!(strict.credential, serde_json::json!({}));
        assert_eq!(strict.input, serde_json::json!({"domain": "example.com"}));
        assert_eq!(strict.protocol_version, LEGACY_SANDBOX_PROTOCOL_VERSION);
        assert_eq!(strict.run_id, "10000000-0000-4000-8000-000000000001");
        let value: Value = serde_json::from_slice(&guest_request).unwrap();
        assert!(value.get("expectedArtifactSha256").is_none());
        assert!(value.get("expectedPublisherKeyIds").is_none());
        assert!(value.get("expectedRegistrySha256").is_none());
    }

    #[test]
    fn rejects_old_host_requests_without_expected_identity() {
        let (runner, _) =
            fixture_runner(r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#);
        let old_host_request = br#"{"actionId":"lookup","connectorId":"reference","connectorVersion":"1.0.0","continuation":null,"credential":{},"input":{},"protocolVersion":"1.0","runId":"10000000-0000-4000-8000-000000000001"}"#;

        let error = runner.execute(old_host_request).unwrap_err();
        assert!(format!("{error:#}").contains("missing field"));
    }

    #[test]
    fn current_guests_receive_the_identity_bound_payload() {
        let mut value = invocation_value(
            "reference",
            "lookup",
            &"a".repeat(64),
            None,
            &["publisher_a"],
        );
        value["protocolVersion"] = Value::String(SANDBOX_PROTOCOL_VERSION.into());
        let request = serde_json::to_vec(&value).unwrap();
        let invocation: InvocationEnvelope = serde_json::from_slice(&request).unwrap();
        let guest_request = guest_invocation_bytes(&invocation, &request).unwrap();

        assert!(matches!(guest_request, Cow::Borrowed(_)));
        assert_eq!(guest_request.as_ref(), request);
        let value: Value = serde_json::from_slice(&guest_request).unwrap();
        assert_eq!(value["expectedArtifactSha256"], "a".repeat(64));
        assert_eq!(
            value["expectedPublisherKeyIds"],
            serde_json::json!(["publisher_a"])
        );
        assert!(value.get("expectedRegistrySha256").is_some());
    }

    #[test]
    fn accepts_an_invocation_at_the_exact_input_limit() {
        let output = r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#;
        let (runner, artifact_sha256) = fixture_runner(output);
        let mut request = invocation_bytes("reference", "lookup", &artifact_sha256, None, &[]);
        request.resize(MAX_INVOCATION_BYTES, b' ');

        assert_eq!(runner.execute(&request).unwrap(), output.as_bytes());
    }

    #[test]
    fn rejects_an_invocation_over_the_input_limit() {
        let (runner, _) =
            fixture_runner(r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#);

        let error = runner
            .execute(&vec![b' '; MAX_INVOCATION_BYTES + 1])
            .unwrap_err();
        assert!(error.to_string().contains("input limit"));
    }

    #[test]
    fn rejects_excessive_nesting_in_untrusted_values() {
        let (runner, artifact_sha256) =
            fixture_runner(r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#);

        for field in ["input", "credential", "continuation"] {
            let mut request = invocation_value("reference", "lookup", &artifact_sha256, None, &[]);
            let mut nested = Value::Null;
            for _ in 0..33 {
                nested = Value::Array(vec![nested]);
            }
            request[field] = nested;
            let error = runner
                .execute(&serde_json::to_vec(&request).unwrap())
                .unwrap_err();
            assert!(
                error.to_string().contains("nesting depth"),
                "unexpected error for {field}: {error:#}"
            );
        }
    }

    #[test]
    fn rejects_malformed_json_escapes_and_trailing_data() {
        let (runner, artifact_sha256) =
            fixture_runner(r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#);
        let mut trailing = invocation_bytes("reference", "lookup", &artifact_sha256, None, &[]);
        trailing.extend_from_slice(b" true");

        for request in [
            br#"{"actionId":"bad\q"}"#.as_slice(),
            br#"{"actionId":"bad\u12xz"}"#.as_slice(),
            br#"{"actionId":"unterminated}"#.as_slice(),
            trailing.as_slice(),
        ] {
            let error = runner.execute(request).unwrap_err();
            assert!(
                error.to_string().contains("invalid JSON"),
                "unexpected error: {error:#}"
            );
        }
    }

    #[test]
    fn structural_scanner_counts_exact_limits_before_deserialization() {
        let exact_array = repeated_array(MAX_INVOCATION_ARRAY_ENTRIES);
        validate_invocation_json_structure(invocation_with_raw_input(&exact_array).as_bytes())
            .unwrap();
        let oversized_array = repeated_array(MAX_INVOCATION_ARRAY_ENTRIES + 1);
        assert!(
            validate_invocation_json_structure(
                invocation_with_raw_input(&oversized_array).as_bytes()
            )
            .unwrap_err()
            .to_string()
            .contains("too complex")
        );

        let exact_object = repeated_object(MAX_INVOCATION_OBJECT_ENTRIES);
        validate_invocation_json_structure(invocation_with_raw_input(&exact_object).as_bytes())
            .unwrap();
        let oversized_object = repeated_object(MAX_INVOCATION_OBJECT_ENTRIES + 1);
        assert!(
            validate_invocation_json_structure(
                invocation_with_raw_input(&oversized_object).as_bytes()
            )
            .unwrap_err()
            .to_string()
            .contains("too complex")
        );

        let exact_nodes = nested_node_array(MAX_INVOCATION_VALUE_NODES);
        validate_invocation_json_structure(invocation_with_raw_input(&exact_nodes).as_bytes())
            .unwrap();
        let oversized_nodes = nested_node_array(MAX_INVOCATION_VALUE_NODES + 1);
        assert!(
            validate_invocation_json_structure(
                invocation_with_raw_input(&oversized_nodes).as_bytes()
            )
            .unwrap_err()
            .to_string()
            .contains("too complex")
        );
    }

    #[test]
    fn structural_scanner_handles_utf8_escapes_and_string_delimiters() {
        validate_invocation_json_structure(
            r#"{"input":{"utf8":"coffee\u00e9 😀","quoted":"\\\"[{,}]\\\\"}}"#.as_bytes(),
        )
        .unwrap();
        assert!(
            validate_invocation_json_structure(b"{\"input\":\"\xf0\x28\x8c\x28\"}")
                .unwrap_err()
                .to_string()
                .contains("invalid JSON")
        );
    }

    #[test]
    fn rejects_unknown_fields_and_oversized_arrays_or_maps() {
        let (runner, artifact_sha256) =
            fixture_runner(r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#);

        let mut unknown = invocation_value("reference", "lookup", &artifact_sha256, None, &[]);
        unknown["unexpected"] = Value::Bool(true);
        assert!(
            format!(
                "{:#}",
                runner
                    .execute(&serde_json::to_vec(&unknown).unwrap())
                    .unwrap_err()
            )
            .contains("unknown field")
        );

        let mut large_array = invocation_value("reference", "lookup", &artifact_sha256, None, &[]);
        large_array["input"] = Value::Array(vec![Value::Null; 131_073]);
        let error = runner
            .execute(&serde_json::to_vec(&large_array).unwrap())
            .unwrap_err();
        assert!(error.to_string().contains("too complex"));

        let mut large_map = invocation_value("reference", "lookup", &artifact_sha256, None, &[]);
        large_map["credential"] = Value::Object(
            (0..65_537)
                .map(|index| (format!("{index:x}"), Value::Null))
                .collect(),
        );
        let error = runner
            .execute(&serde_json::to_vec(&large_map).unwrap())
            .unwrap_err();
        assert!(error.to_string().contains("too complex"));

        let mut complex_value =
            invocation_value("reference", "lookup", &artifact_sha256, None, &[]);
        complex_value["input"] = Value::Array(
            (0..16_384)
                .map(|_| Value::Array(vec![Value::from(0); 16]))
                .collect(),
        );
        let error = runner
            .execute(&serde_json::to_vec(&complex_value).unwrap())
            .unwrap_err();
        assert!(error.to_string().contains("too complex"));

        let mut supported_large_value =
            invocation_value("reference", "lookup", &artifact_sha256, None, &[]);
        supported_large_value["input"] = Value::Array(vec![Value::Null; 257]);
        runner
            .execute(&serde_json::to_vec(&supported_large_value).unwrap())
            .unwrap();

        let mut publisher_ids =
            invocation_value("reference", "lookup", &artifact_sha256, None, &[]);
        publisher_ids["expectedPublisherKeyIds"] = Value::Array(
            (0..33)
                .map(|index| Value::String(format!("publisher_{index:02}")))
                .collect(),
        );
        let error = runner
            .execute(&serde_json::to_vec(&publisher_ids).unwrap())
            .unwrap_err();
        assert!(error.to_string().contains("invalid expected identity"));
    }

    #[test]
    fn validates_http_continuation_serialized_byte_boundaries() {
        let invocation = test_invocation(SANDBOX_PROTOCOL_VERSION);
        let exact_ascii = Value::String("x".repeat(MAX_HTTP_CONTINUATION_STATE_BYTES - 2));
        assert_eq!(
            serde_json::to_vec(&exact_ascii).unwrap().len(),
            MAX_HTTP_CONTINUATION_STATE_BYTES
        );
        validate_result(
            &http_request_result(SANDBOX_PROTOCOL_VERSION, &exact_ascii),
            &invocation,
        )
        .unwrap();

        let one_byte_over = Value::String("x".repeat(MAX_HTTP_CONTINUATION_STATE_BYTES - 1));
        assert_eq!(
            serde_json::to_vec(&one_byte_over).unwrap().len(),
            MAX_HTTP_CONTINUATION_STATE_BYTES + 1
        );
        assert!(
            validate_result(
                &http_request_result(SANDBOX_PROTOCOL_VERSION, &one_byte_over),
                &invocation,
            )
            .unwrap_err()
            .to_string()
            .contains("JSON byte limit")
        );

        let exact_utf8 = Value::String(format!(
            "{}aa",
            "😀".repeat((MAX_HTTP_CONTINUATION_STATE_BYTES - 4) / 4)
        ));
        assert_eq!(
            serde_json::to_vec(&exact_utf8).unwrap().len(),
            MAX_HTTP_CONTINUATION_STATE_BYTES
        );
        validate_http_continuation(&invocation, &exact_utf8).unwrap();

        let escaped = Value::String("\"".repeat(MAX_HTTP_CONTINUATION_STATE_BYTES / 2));
        assert!(escaped.as_str().unwrap().len() < MAX_HTTP_CONTINUATION_STATE_BYTES);
        assert!(
            validate_http_continuation(&invocation, &escaped)
                .unwrap_err()
                .to_string()
                .contains("JSON byte limit")
        );
    }

    #[test]
    fn validates_http_continuation_against_the_next_host_invocation() {
        let state = Value::Null;
        let mut exact = test_invocation(SANDBOX_PROTOCOL_VERSION);
        exact.input = Value::String(String::new());
        let mut measured = exact.clone();
        measured.continuation = serde_json::json!({
            "response": {"bodyBase64": "", "headers": {}, "status": 100},
            "state": state,
        });
        let overhead = serde_json::to_vec(&measured).unwrap().len();
        exact.input = Value::String("x".repeat(MAX_INVOCATION_BYTES - overhead));
        validate_http_continuation(&exact, &state).unwrap();

        exact.input = Value::String(format!("{}x", exact.input.as_str().unwrap()));
        assert!(
            validate_http_continuation(&exact, &state)
                .unwrap_err()
                .to_string()
                .contains("next invocation")
        );
    }

    #[test]
    fn rejects_mismatched_expected_registry_identity_before_execution() {
        let output = r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#;
        let fixture = fixture_module(output, "reference", "1.0.0");
        let artifact_sha256 = fixture.artifact_sha256.clone();
        let runner = ConnectorRunner::from_registry(
            fixture.directory.path(),
            fixture.registry,
            RunnerLimits::default(),
        )
        .unwrap();

        for request in [
            invocation_bytes("reference", "lookup", &"0".repeat(64), None, &[]),
            invocation_bytes(
                "reference",
                "lookup",
                &artifact_sha256,
                Some(&"1".repeat(64)),
                &[],
            ),
            invocation_bytes(
                "reference",
                "lookup",
                &artifact_sha256,
                None,
                &["publisher_a"],
            ),
        ] {
            let error = runner.execute(&request).unwrap_err();
            assert!(error.to_string().contains("installed registry identity"));
        }
    }

    #[test]
    fn versions_unknown_failures_without_rewriting_legacy_results() {
        let unknown =
            br#"{"protocolVersion":"1.1","step":{"code":"unknown","kind":"failure","message":"unknown","retryable":false}}"#;
        validate_result(unknown, &test_invocation(SANDBOX_PROTOCOL_VERSION)).unwrap();
        let legacy_unknown =
            br#"{"protocolVersion":"1.0","step":{"code":"unknown","kind":"failure","message":"unknown","retryable":false}}"#;
        assert!(
            validate_result(
                legacy_unknown,
                &test_invocation(LEGACY_SANDBOX_PROTOCOL_VERSION)
            )
            .is_err()
        );
    }

    #[test]
    fn executes_the_documented_reference_registry() {
        let registry_path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../examples/connectors/reference/registry.json");
        let trust = RegistryTrustPolicy::from_json(
            r#"{"byok_grid_reference_2026":"d30d04cc80d66bff277650ce03561ed543a321921199f48de5c20355bb213e86"}"#,
            false,
            None,
        )
        .unwrap();
        let registry_bytes = fs::read(&registry_path).unwrap();
        let registry: RegistryFile = serde_json::from_slice(&registry_bytes).unwrap();
        let artifact_sha256 = &registry.connectors[0].artifact.sha256;
        let registry_sha256 = hex::encode(Sha256::digest(&registry_bytes));
        let runner =
            ConnectorRunner::from_registry_path(registry_path, RunnerLimits::default(), &trust)
                .unwrap();
        assert_eq!(runner.registry_sha256(), Some(registry_sha256.as_str()));
        let invocation = invocation_bytes(
            "community_reference",
            "verify_isolation",
            artifact_sha256,
            Some(&registry_sha256),
            &["byok_grid_reference_2026"],
        );
        let output = runner.execute(&invocation).unwrap();
        let value: Value = serde_json::from_slice(&output).unwrap();
        assert_eq!(value["step"]["output"]["isolation"], "no-host-imports");
    }

    #[test]
    fn authenticates_exact_registry_bytes_and_rejects_tampering() {
        let directory = TempDir::new().unwrap();
        let registry_path = directory.path().join("registry.json");
        let signature_path = appended_signature_path(&registry_path);
        let registry_bytes = b"{\"connectors\":[]}\n";
        fs::write(&registry_path, registry_bytes).unwrap();
        let signing_key = SigningKey::from_bytes(&[7_u8; 32]);
        let mut signed_bytes = REGISTRY_SIGNATURE_CONTEXT.to_vec();
        signed_bytes.extend_from_slice(registry_bytes);
        let signature = signing_key.sign(&signed_bytes);
        fs::write(
            &signature_path,
            serde_json::to_vec(&serde_json::json!({
                "signatures": [{
                    "keyId": "test_publisher",
                    "signature": hex::encode(signature.to_bytes()),
                }],
                "version": 1,
            }))
            .unwrap(),
        )
        .unwrap();
        let trust = RegistryTrustPolicy::from_json(
            &serde_json::json!({
                "test_publisher": hex::encode(signing_key.verifying_key().to_bytes()),
            })
            .to_string(),
            false,
            None,
        )
        .unwrap();

        verify_registry_signature(&registry_path, registry_bytes, &trust).unwrap();
        let error = verify_registry_signature(&registry_path, b"{\"connectors\":[ ]}\n", &trust)
            .unwrap_err();
        assert!(error.to_string().contains("no valid signature"));

        let unsigned = RegistryTrustPolicy::from_json("{}", true, None).unwrap();
        verify_registry_signature(&registry_path, b"changed", &unsigned).unwrap();
        let secure_default = RegistryTrustPolicy::from_json("{}", false, None).unwrap();
        assert!(
            verify_registry_signature(&registry_path, registry_bytes, &secure_default)
                .unwrap_err()
                .to_string()
                .contains("trusted publisher key")
        );
    }

    #[test]
    fn rejects_imported_capabilities_and_digest_changes() {
        let directory = TempDir::new().unwrap();
        let artifact_path = directory.path().join("unsafe.wat");
        let artifact = br#"(module (import "env" "fetch" (func)) (memory (export "memory") 1) (func (export "alloc") (param i32) (result i32) i32.const 0) (func (export "execute") (param i32 i32) (result i64) i64.const 0))"#;
        fs::write(&artifact_path, artifact).unwrap();
        let entry = RegistryEntry {
            artifact: RegistryArtifact {
                path: PathBuf::from("unsafe.wat"),
                sha256: hex::encode(Sha256::digest(artifact)),
            },
            catalog: true,
            manifest: RegistryManifestIdentity {
                id: "reference".into(),
                version: "1.0.0".into(),
            },
        };
        let error = ConnectorRunner::from_registry(
            directory.path(),
            RegistryFile {
                connectors: vec![entry.clone()],
            },
            RunnerLimits::default(),
        )
        .err()
        .unwrap();
        assert!(error.to_string().contains("imports host capabilities"));

        let changed = RegistryEntry {
            artifact: RegistryArtifact {
                sha256: "0".repeat(64),
                ..entry.artifact.clone()
            },
            ..entry
        };
        let error = ConnectorRunner::from_registry(
            directory.path(),
            RegistryFile {
                connectors: vec![changed],
            },
            RunnerLimits::default(),
        )
        .err()
        .unwrap();
        assert!(error.to_string().contains("digest mismatch"));
    }

    #[test]
    fn fuel_stops_non_terminating_guest_code() {
        let directory = TempDir::new().unwrap();
        let artifact = br#"(module (memory (export "memory") 1) (func (export "alloc") (param i32) (result i32) i32.const 0) (func (export "execute") (param i32 i32) (result i64) (loop $forever br $forever) i64.const 0))"#;
        fs::write(directory.path().join("loop.wat"), artifact).unwrap();
        let artifact_sha256 = hex::encode(Sha256::digest(artifact));
        let runner = ConnectorRunner::from_registry(
            directory.path(),
            RegistryFile {
                connectors: vec![RegistryEntry {
                    artifact: RegistryArtifact {
                        path: PathBuf::from("loop.wat"),
                        sha256: artifact_sha256.clone(),
                    },
                    catalog: true,
                    manifest: RegistryManifestIdentity {
                        id: "reference".into(),
                        version: "1.0.0".into(),
                    },
                }],
            },
            RunnerLimits {
                fuel: 10_000,
                memory_bytes: 1_048_576,
            },
        )
        .unwrap();
        let request = invocation_bytes("reference", "lookup", &artifact_sha256, None, &[]);
        let error = runner.execute(&request).unwrap_err();
        assert!(format!("{error:#}").contains("fuel"));
    }

    #[test]
    fn memory_limit_rejects_an_oversized_guest() {
        let directory = TempDir::new().unwrap();
        let artifact = br#"(module (memory (export "memory") 32) (func (export "alloc") (param i32) (result i32) i32.const 0) (func (export "execute") (param i32 i32) (result i64) i64.const 0))"#;
        fs::write(directory.path().join("oversized.wat"), artifact).unwrap();
        let artifact_sha256 = hex::encode(Sha256::digest(artifact));
        let runner = ConnectorRunner::from_registry(
            directory.path(),
            RegistryFile {
                connectors: vec![RegistryEntry {
                    artifact: RegistryArtifact {
                        path: PathBuf::from("oversized.wat"),
                        sha256: artifact_sha256.clone(),
                    },
                    catalog: true,
                    manifest: RegistryManifestIdentity {
                        id: "reference".into(),
                        version: "1.0.0".into(),
                    },
                }],
            },
            RunnerLimits {
                fuel: 10_000,
                memory_bytes: 1_048_576,
            },
        )
        .unwrap();
        let request = invocation_bytes("reference", "lookup", &artifact_sha256, None, &[]);
        let error = runner.execute(&request).unwrap_err();
        assert!(format!("{error:#}").contains("memory"));
    }

    #[test]
    fn table_element_limit_rejects_a_large_initial_table() {
        let directory = TempDir::new().unwrap();
        let artifact = format!(
            "(module (table {} funcref) (memory (export \"memory\") 1) (func (export \"alloc\") (param i32) (result i32) i32.const 0) (func (export \"execute\") (param i32 i32) (result i64) i64.const 0))",
            MAX_TABLE_ELEMENTS + 1
        );
        fs::write(directory.path().join("large-table.wat"), &artifact).unwrap();
        let artifact_sha256 = hex::encode(Sha256::digest(artifact.as_bytes()));
        let runner = ConnectorRunner::from_registry(
            directory.path(),
            RegistryFile {
                connectors: vec![RegistryEntry {
                    artifact: RegistryArtifact {
                        path: PathBuf::from("large-table.wat"),
                        sha256: artifact_sha256.clone(),
                    },
                    catalog: true,
                    manifest: RegistryManifestIdentity {
                        id: "reference".into(),
                        version: "1.0.0".into(),
                    },
                }],
            },
            RunnerLimits::default(),
        )
        .unwrap();
        let request = invocation_bytes("reference", "lookup", &artifact_sha256, None, &[]);

        let error = runner.execute(&request).unwrap_err();
        assert!(format!("{error:#}").contains("table"));
    }

    #[test]
    fn table_element_limit_rejects_guest_growth() {
        let output = r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#;
        let directory = TempDir::new().unwrap();
        let pointer = 4_096_u64;
        let packed = (pointer << 32) | output.len() as u64;
        let escaped = output.replace('\\', "\\\\").replace('"', "\\\"");
        let artifact = format!(
            r#"(module
              (table 1 funcref)
              (memory (export "memory") 1)
              (func (export "alloc") (param i32) (result i32) i32.const 0)
              (func (export "execute") (param i32 i32) (result i64)
                ref.null func
                i32.const {MAX_TABLE_ELEMENTS}
                table.grow
                i32.const -1
                i32.ne
                if unreachable end
                i64.const {packed})
              (data (i32.const {pointer}) "{escaped}"))"#
        );
        fs::write(directory.path().join("grow-table.wat"), &artifact).unwrap();
        let artifact_sha256 = hex::encode(Sha256::digest(artifact.as_bytes()));
        let runner = ConnectorRunner::from_registry(
            directory.path(),
            RegistryFile {
                connectors: vec![RegistryEntry {
                    artifact: RegistryArtifact {
                        path: PathBuf::from("grow-table.wat"),
                        sha256: artifact_sha256.clone(),
                    },
                    catalog: true,
                    manifest: RegistryManifestIdentity {
                        id: "reference".into(),
                        version: "1.0.0".into(),
                    },
                }],
            },
            RunnerLimits::default(),
        )
        .unwrap();
        let request = invocation_bytes("reference", "lookup", &artifact_sha256, None, &[]);

        assert_eq!(runner.execute(&request).unwrap(), output.as_bytes());
    }

    #[test]
    fn table_limit_rejects_multiple_guest_tables() {
        let directory = TempDir::new().unwrap();
        let artifact = br#"(module (table 1 funcref) (table 1 funcref) (memory (export "memory") 1) (func (export "alloc") (param i32) (result i32) i32.const 0) (func (export "execute") (param i32 i32) (result i64) i64.const 0))"#;
        fs::write(directory.path().join("tables.wat"), artifact).unwrap();
        let artifact_sha256 = hex::encode(Sha256::digest(artifact));
        let runner = ConnectorRunner::from_registry(
            directory.path(),
            RegistryFile {
                connectors: vec![RegistryEntry {
                    artifact: RegistryArtifact {
                        path: PathBuf::from("tables.wat"),
                        sha256: artifact_sha256.clone(),
                    },
                    catalog: true,
                    manifest: RegistryManifestIdentity {
                        id: "reference".into(),
                        version: "1.0.0".into(),
                    },
                }],
            },
            RunnerLimits::default(),
        )
        .unwrap();
        let request = invocation_bytes("reference", "lookup", &artifact_sha256, None, &[]);

        let error = runner.execute(&request).unwrap_err();
        assert!(format!("{error:#}").contains("table"));
    }

    #[test]
    fn invocation_requires_a_real_uuid_shape() {
        let fixture = fixture_module(
            r#"{"protocolVersion":"1.0","step":{"kind":"complete","output":null}}"#,
            "reference",
            "1.0.0",
        );
        let mut malformed: Value = serde_json::from_slice(&invocation_bytes(
            "reference",
            "lookup",
            &fixture.artifact_sha256,
            None,
            &[],
        ))
        .unwrap();
        malformed["runId"] = Value::String("zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz".into());
        let runner = ConnectorRunner::from_registry(
            fixture.directory.path(),
            fixture.registry,
            RunnerLimits::default(),
        )
        .unwrap();
        assert!(
            runner
                .execute(&serde_json::to_vec(&malformed).unwrap())
                .is_err()
        );
    }

    #[test]
    fn authenticates_requests_without_timing_sensitive_comparison() {
        let secret = b"a deployment secret with at least 32 bytes";
        assert_eq!(
            sign_request(secret, 123, b"{}"),
            "8d524e1773cbf6e03b66b2a33258d328a59322fbb4ec279f689b7466a9b99b83"
        );
        let timestamp = 1_785_565_000;
        let body = invocation_bytes("reference", "lookup", &"0".repeat(64), None, &[]);
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-byok-grid-timestamp",
            HeaderValue::from_str(&timestamp.to_string()).unwrap(),
        );
        headers.insert(
            "x-byok-grid-signature",
            HeaderValue::from_str(&sign_request(secret, timestamp, &body)).unwrap(),
        );
        verify_request_signature(secret, &headers, &body, timestamp).unwrap();
        assert!(verify_request_signature(secret, &headers, b"changed", timestamp).is_err());
        assert!(verify_request_signature(secret, &headers, &body, timestamp + 61).is_err());
    }

    fn invocation_with_raw_input(input: &str) -> String {
        format!(r#"{{"input":{input}}}"#)
    }

    fn repeated_array(entries: usize) -> String {
        let mut value = String::with_capacity(entries.saturating_mul(5) + 2);
        value.push('[');
        for index in 0..entries {
            if index > 0 {
                value.push(',');
            }
            value.push_str("null");
        }
        value.push(']');
        value
    }

    fn repeated_object(entries: usize) -> String {
        let mut value = String::with_capacity(entries.saturating_mul(13) + 2);
        value.push('{');
        for index in 0..entries {
            if index > 0 {
                value.push(',');
            }
            value.push('"');
            value.push_str(&index.to_string());
            value.push_str("\":null");
        }
        value.push('}');
        value
    }

    fn nested_node_array(nodes: usize) -> String {
        assert!(nodes >= 3);
        let child_arrays = (nodes - 1) / 2;
        let mut value = String::with_capacity(child_arrays.saturating_mul(7) + 8);
        value.push('[');
        value.push_str(if nodes.is_multiple_of(2) {
            "[null,null]"
        } else {
            "[null]"
        });
        for _ in 1..child_arrays {
            value.push_str(",[null]");
        }
        value.push(']');
        value
    }

    fn http_request_result(protocol_version: &str, state: &Value) -> Vec<u8> {
        serde_json::to_vec(&serde_json::json!({
            "protocolVersion": protocol_version,
            "step": {
                "kind": "http_request",
                "request": {
                    "bodyBase64": null,
                    "headers": {},
                    "method": "POST",
                    "url": "https://example.com/write",
                },
                "state": state,
            },
        }))
        .unwrap()
    }

    fn test_invocation(protocol_version: &str) -> InvocationEnvelope {
        let mut value = invocation_value("reference", "lookup", &"a".repeat(64), None, &[]);
        value["protocolVersion"] = Value::String(protocol_version.into());
        serde_json::from_value(value).unwrap()
    }

    fn fixture_runner(output: &str) -> (ConnectorRunner, String) {
        let fixture = fixture_module(output, "reference", "1.0.0");
        let artifact_sha256 = fixture.artifact_sha256.clone();
        let runner = ConnectorRunner::from_registry(
            fixture.directory.path(),
            fixture.registry,
            RunnerLimits::default(),
        )
        .unwrap();
        (runner, artifact_sha256)
    }

    fn invocation_bytes(
        connector_id: &str,
        action_id: &str,
        artifact_sha256: &str,
        registry_sha256: Option<&str>,
        publisher_key_ids: &[&str],
    ) -> Vec<u8> {
        serde_json::to_vec(&invocation_value(
            connector_id,
            action_id,
            artifact_sha256,
            registry_sha256,
            publisher_key_ids,
        ))
        .unwrap()
    }

    fn invocation_value(
        connector_id: &str,
        action_id: &str,
        artifact_sha256: &str,
        registry_sha256: Option<&str>,
        publisher_key_ids: &[&str],
    ) -> Value {
        serde_json::json!({
            "actionId": action_id,
            "connectorId": connector_id,
            "connectorVersion": "1.0.0",
            "continuation": null,
            "credential": {},
            "expectedArtifactSha256": artifact_sha256,
            "expectedPublisherKeyIds": publisher_key_ids,
            "expectedRegistrySha256": registry_sha256,
            "input": {"domain": "example.com"},
            "protocolVersion": "1.0",
            "runId": "10000000-0000-4000-8000-000000000001",
        })
    }

    struct FixtureModule {
        artifact_sha256: String,
        directory: TempDir,
        registry: RegistryFile,
    }

    fn fixture_module(output: &str, connector_id: &str, version: &str) -> FixtureModule {
        let directory = TempDir::new().unwrap();
        let pointer = MAX_INVOCATION_BYTES as u64;
        let packed = (pointer << 32) | output.len() as u64;
        let escaped = output.replace('\\', "\\\\").replace('"', "\\\"");
        let artifact = format!(
            r#"(module
              (memory (export "memory") 17)
              (func (export "alloc") (param i32) (result i32) i32.const 0)
              (func (export "execute") (param i32 i32) (result i64) i64.const {packed})
              (data (i32.const {pointer}) "{escaped}"))"#
        );
        fs::write(directory.path().join("reference.wat"), artifact.as_bytes()).unwrap();
        let artifact_sha256 = hex::encode(Sha256::digest(artifact.as_bytes()));
        FixtureModule {
            artifact_sha256: artifact_sha256.clone(),
            registry: RegistryFile {
                connectors: vec![RegistryEntry {
                    artifact: RegistryArtifact {
                        path: PathBuf::from("reference.wat"),
                        sha256: artifact_sha256,
                    },
                    catalog: true,
                    manifest: RegistryManifestIdentity {
                        id: connector_id.into(),
                        version: version.into(),
                    },
                }],
            },
            directory,
        }
    }
}
