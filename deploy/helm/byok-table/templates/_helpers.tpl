{{- define "byok-table.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "byok-table.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name (include "byok-table.name" .) | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}

{{- define "byok-table.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "byok-table.labels" -}}
helm.sh/chart: {{ include "byok-table.chart" . }}
app.kubernetes.io/name: {{ include "byok-table.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{- define "byok-table.selectorLabels" -}}
app.kubernetes.io/name: {{ include "byok-table.name" .root }}
app.kubernetes.io/instance: {{ .root.Release.Name }}
app.kubernetes.io/component: {{ .component }}
{{- end }}

{{- define "byok-table.image" -}}
{{- $root := index . 0 -}}
{{- $component := index . 1 -}}
{{- $image := (index $root.Values $component).image -}}
{{- if $image.digest -}}
{{- printf "%s@%s" $image.repository $image.digest -}}
{{- else -}}
{{- printf "%s:%s" $image.repository ($image.tag | default $root.Chart.AppVersion) -}}
{{- end -}}
{{- end }}

{{- define "byok-table.secretName" -}}
{{- if .Values.secrets.create -}}
{{- printf "%s-secrets" (include "byok-table.fullname" .) -}}
{{- else -}}
{{- required "secrets.existingSecret is required when secrets.create=false" .Values.secrets.existingSecret -}}
{{- end -}}
{{- end }}

{{- define "byok-table.serviceAccountName" -}}
{{- $root := index . 0 -}}
{{- $component := index . 1 -}}
{{- $key := printf "%sName" $component -}}
{{- if $root.Values.serviceAccount.create -}}
{{- printf "%s-%s" (include "byok-table.fullname" $root) ($component | kebabcase) | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- required (printf "serviceAccount.%s must be set when serviceAccount.create=false" $key) (index $root.Values.serviceAccount $key) -}}
{{- end -}}
{{- end }}
