import type { CSSProperties } from 'react';
import { LandingMotion } from '@/components/landing-motion';

export default function Home() {
  return (
    <>
      <LandingMotion />
      <header id="nav" className="top">
        <nav className="container" aria-label="Main navigation">
          <span className="wordmark">BYOK Table</span>
          <div className="nav-links">
            <a href="#quick-start">How it works</a>
            <a href="#features">Features</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </div>
          <a
            className="btn btn-secondary"
            href="https://github.com/mherzog4/byok-table"
          >
            Clone on GitHub
          </a>
          <span className="sr-only" aria-hidden="true">
            How it works (#quick-start) · Features (#features) · Pricing
            (#pricing) · FAQ (#faq)
          </span>
        </nav>
      </header>

      <main>
        <section
          id="hero"
          className="container hero"
          data-flow="center"
          data-bg="background"
        >
          <h1 data-reveal-load="">The open-source Clay alternative</h1>
          <p
            className="lede"
            data-reveal-load=""
            style={{ '--reveal-delay': '70ms' } as CSSProperties}
          >
            BYOK Table gives technical GTM engineers an editable grid for
            enriching account lists and a visual builder for GTM workflows. Fork
            it to change how it works. You host it yourself, and your data and
            AI providers bill you directly.
          </p>
          <ul
            className="checks"
            data-reveal-load=""
            style={{ '--reveal-delay': '140ms' } as CSSProperties}
          >
            <li>
              <span aria-hidden="true">✓</span>Waterfall enrichment across your
              own data providers
            </li>
            <li>
              <span aria-hidden="true">✓</span>Preview bulk runs before they
              call your providers
            </li>
            <li>
              <span aria-hidden="true">✓</span>Use the same tables in the grid,
              the CLI, and your coding agent
            </li>
          </ul>
          <div
            className="actions"
            data-reveal-load=""
            style={{ '--reveal-delay': '210ms' } as CSSProperties}
          >
            <a
              className="btn btn-main"
              href="https://github.com/mherzog4/byok-table"
            >
              Clone on GitHub
            </a>
            <a className="btn btn-secondary" href="#quick-start">
              Quick start
            </a>
          </div>
          <p
            className="note"
            data-reveal-load=""
            style={{ '--reveal-delay': '280ms' } as CSSProperties}
          >
            MIT-licensed. Try it with demo data, no account needed.
          </p>
          <figure
            className="hero-figure hv"
            aria-label="Editable enrichment grid with company data and waterfall results"
          >
            <div className="product hv-a">
              <div className="product-head">
                <span className="product-title">Target accounts</span>
                <span className="product-meta">6 rows</span>
                <div className="tabs">
                  <span className="current">Grid</span>
                  <span>Workflow</span>
                </div>
              </div>
              <div className="product-body">
                <table className="grid">
                  <colgroup>
                    <col style={{ width: '40px' }} />
                    <col style={{ width: '17%' }} />
                    <col className="hide-tablet" style={{ width: '18%' }} />
                    <col className="hide-mobile" style={{ width: '10%' }} />
                    <col className="wcell" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th className="idx">#</th>
                      <th>Company</th>
                      <th className="hide-tablet">Domain</th>
                      <th className="num hide-mobile">Employees</th>
                      <th className="wf wcell">
                        Work email{' '}
                        <span
                          className="source"
                          style={{ display: 'inline', marginLeft: '6px' }}
                        >
                          waterfall · 3 providers
                        </span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="hv-quiet">
                      <td className="idx">1</td>
                      <td className="company">Northwind Labs</td>
                      <td className="mono dim hide-tablet">
                        northwind.example
                      </td>
                      <td className="mono num hide-mobile">1,240</td>
                      <td className="mono wf">
                        <span className="email">alice@northwind.example</span>
                        <span className="source">Hunter</span>
                      </td>
                    </tr>
                    <tr>
                      <td className="idx">2</td>
                      <td className="company">Harbor Works</td>
                      <td className="mono dim hide-tablet">
                        harborworks.example
                      </td>
                      <td className="mono num hide-mobile">320</td>
                      <td className="mono wf selected wcell">
                        <div className="hv-a-cell">
                          <span className="hv-stack">
                            <span className="hv-st a-wait rm-hide" data-anim="">
                              <span className="hv-col">
                                <span className="email dim">—</span>
                                <span className="source">Queued</span>
                              </span>
                            </span>
                            <span className="hv-st a-run1 rm-hide" data-anim="">
                              <span className="hv-col">
                                <span className="email">Looking up…</span>
                                <span className="source">
                                  Provider 1 · Hunter
                                </span>
                              </span>
                              <span className="hv-dots" aria-hidden="true">
                                <i></i>
                                <i></i>
                                <i></i>
                              </span>
                            </span>
                            <span className="hv-st a-miss rm-hide" data-anim="">
                              <span className="hv-col">
                                <span className="email dim">No match</span>
                                <span className="source">
                                  Provider 1 · Hunter · miss
                                </span>
                              </span>
                            </span>
                            <span className="hv-st a-run2 rm-hide" data-anim="">
                              <span className="hv-col">
                                <span className="email">Falling back…</span>
                                <span className="source">
                                  Provider 2 · Demo
                                </span>
                              </span>
                              <span className="hv-dots" aria-hidden="true">
                                <i></i>
                                <i></i>
                                <i></i>
                              </span>
                            </span>
                            <span className="hv-st a-hit rm-show" data-anim="">
                              <span className="hv-col">
                                <span className="email">
                                  sam@harborworks.example
                                </span>
                                <span className="source">
                                  Provider 2 · Demo · match
                                </span>
                              </span>
                            </span>
                          </span>
                          <span className="hv-trail" aria-hidden="true">
                            <span
                              style={{
                                position: 'relative',
                                display: 'inline-grid',
                              }}
                            >
                              <span
                                className="hv-step t-s1-idle rm-hide"
                                data-anim=""
                                style={{ gridArea: '1/1' }}
                              >
                                <b>1</b> Hunter
                              </span>
                              <span
                                className="hv-step s1-run t-s1-run rm-hide"
                                data-anim=""
                                style={{ gridArea: '1/1' }}
                              >
                                <b>1</b> Hunter · checking
                              </span>
                              <span
                                className="hv-step s1-miss t-s1-miss rm-show"
                                data-anim=""
                                style={{ gridArea: '1/1' }}
                              >
                                <b>1</b> Hunter · miss
                              </span>
                            </span>
                            <span
                              className="hv-arrow t-arrow rm-show"
                              data-anim=""
                            >
                              →
                            </span>
                            <span
                              style={{
                                position: 'relative',
                                display: 'inline-grid',
                              }}
                            >
                              <span
                                className="hv-step t-s2-idle rm-hide"
                                data-anim=""
                                style={{ gridArea: '1/1' }}
                              >
                                <b>2</b> Demo
                              </span>
                              <span
                                className="hv-step s2-run t-s2-run rm-hide"
                                data-anim=""
                                style={{ gridArea: '1/1' }}
                              >
                                <b>2</b> Demo · checking
                              </span>
                              <span
                                className="hv-step s2-ok t-s2-ok rm-show"
                                data-anim=""
                                style={{ gridArea: '1/1' }}
                              >
                                <b>2</b> Demo · match
                              </span>
                            </span>
                          </span>
                        </div>
                      </td>
                    </tr>
                    <tr className="hv-quiet">
                      <td className="idx">3</td>
                      <td className="company">Fieldnote</td>
                      <td className="mono dim hide-tablet">
                        fieldnote.example
                      </td>
                      <td className="mono num hide-mobile">85</td>
                      <td className="mono wf">
                        <span className="email">maya@fieldnote.example</span>
                        <span className="source">Hunter</span>
                      </td>
                    </tr>
                    <tr className="hv-quiet">
                      <td className="idx">4</td>
                      <td className="company">Arc &amp; Oak</td>
                      <td className="mono dim hide-tablet">
                        arcandoak.example
                      </td>
                      <td className="mono num hide-mobile">2,100</td>
                      <td className="mono wf">
                        <span className="email">leo@arcandoak.example</span>
                        <span className="source">Demo</span>
                      </td>
                    </tr>
                    <tr className="hv-quiet">
                      <td className="idx">5</td>
                      <td className="company">Lumen Supply</td>
                      <td className="mono dim hide-tablet">
                        lumensupply.example
                      </td>
                      <td className="mono num hide-mobile">460</td>
                      <td className="mono wf">
                        <span className="email">iris@lumensupply.example</span>
                        <span className="source">Hunter</span>
                      </td>
                    </tr>
                    <tr className="hv-quiet">
                      <td className="idx">6</td>
                      <td className="company">Parallel Studio</td>
                      <td className="mono dim hide-tablet">parallel.example</td>
                      <td className="mono num hide-mobile">64</td>
                      <td className="mono wf">
                        <span className="email">noah@parallel.example</span>
                        <span className="source">Hunter</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="product-foot hv-foot">
                <span
                  className="hv-foot-l"
                  style={{
                    position: 'relative',
                    minWidth: '190px',
                    height: '16px',
                  }}
                >
                  <span
                    className="a-status-run rm-hide"
                    data-anim=""
                    style={{
                      position: 'absolute',
                      left: '0',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <i className="dot warn"></i>Row 2 · waterfall running
                  </span>
                  <span
                    className="a-status-done rm-show"
                    data-anim=""
                    style={{
                      position: 'absolute',
                      left: '0',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <i className="dot"></i>Row 2 · matched on provider 2
                  </span>
                </span>
                <span className="hv-keys">
                  <span className="hv-badge">
                    <svg
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="3" y="7" width="10" height="7" rx="1.5" />
                      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
                    </svg>
                    Hunter · own key
                  </span>
                  <span className="hv-badge">
                    <svg
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="3" y="7" width="10" height="7" rx="1.5" />
                      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
                    </svg>
                    OpenAI · own key
                  </span>
                  <span className="hv-badge ok">
                    <svg
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3.5 8.5l3 3 6-6.5" />
                    </svg>
                    0 platform credits
                  </span>
                </span>
              </div>
            </div>
          </figure>
        </section>

        <section
          id="how-it-works"
          className="section"
          data-flow="grid"
          data-bg="surface"
        >
          <span id="quick-start" aria-hidden="true"></span>
          <div className="container">
            <div className="section-head" data-reveal="">
              <h2>Try the demo, then enrich your own accounts</h2>
            </div>
            <ol className="steps" data-reveal-row="">
              <li className="step">
                <div
                  className="step-visual"
                  aria-label="Local grid showing quickstart demo company rows"
                >
                  <div className="mini hv-mini hiw-visual-qs">
                    <div className="hv-term" aria-hidden="true">
                      <div>
                        <span className="p">$</span> npm install
                      </div>
                      <div>
                        <span className="p">$</span> npm run quickstart
                      </div>
                      <div className="ok">✓ app + worker · local SQLite</div>
                    </div>
                    <div className="mini-head">
                      <b>Target accounts</b>
                      <span>demo · 5 rows</span>
                    </div>
                    <div className="mini-rows">
                      <div
                        className="mini-row hv-quiet"
                        style={{ gridTemplateColumns: '16px 1fr' }}
                      >
                        <span className="n">1</span>
                        <span className="c">Northwind Labs</span>
                      </div>
                      <div
                        className="mini-row hv-quiet"
                        style={{ gridTemplateColumns: '16px 1fr' }}
                      >
                        <span className="n">2</span>
                        <span className="c">Harbor Works</span>
                      </div>
                      <div
                        className="mini-row hv-quiet"
                        style={{ gridTemplateColumns: '16px 1fr' }}
                      >
                        <span className="n">3</span>
                        <span className="c">Fieldnote</span>
                      </div>
                      <div
                        className="mini-row hv-quiet"
                        style={{ gridTemplateColumns: '16px 1fr' }}
                      >
                        <span className="n">4</span>
                        <span className="c">Arc &amp; Oak</span>
                      </div>
                      <div
                        className="mini-row hv-quiet"
                        style={{ gridTemplateColumns: '16px 1fr' }}
                      >
                        <span className="n">5</span>
                        <span className="c">Lumen Supply</span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="step-copy">
                  <span className="step-num">01</span>
                  <h3>Clone it and start with demo data</h3>
                  <p>
                    Run <code>npm install</code> and{' '}
                    <code>npm run quickstart</code>. BYOK Table starts the app
                    and worker on a local SQLite file and adds five sample rows.
                    The demo connector needs no API key.
                  </p>
                </div>
              </li>
              <li className="step">
                <div
                  className="step-visual"
                  aria-label="Waterfall column with ordered providers and credentials"
                >
                  <div className="mini hv-mini hiw-visual-wf">
                    <div className="mini-head">
                      <b>Work email</b>
                      <span>waterfall · 3 providers</span>
                    </div>
                    <div className="mini-rows">
                      <div
                        className="mini-row"
                        style={{ gridTemplateColumns: '20px 1fr auto' }}
                      >
                        <span className="n">01</span>
                        <span className="c">Hunter</span>
                        <span className="hv-key">
                          <svg
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <rect x="3" y="7" width="10" height="7" rx="1.5" />
                            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
                          </svg>
                          own key
                        </span>
                      </div>
                      <div
                        className="mini-row"
                        style={{ gridTemplateColumns: '20px 1fr auto' }}
                      >
                        <span className="n">02</span>
                        <span className="c">Demo</span>
                        <span className="hv-key none">no key</span>
                      </div>
                      <div
                        className="mini-row"
                        style={{ gridTemplateColumns: '20px 1fr auto' }}
                      >
                        <span className="n">03</span>
                        <span className="c">HTTPS lookup</span>
                        <span className="hv-key">
                          <svg
                            viewBox="0 0 16 16"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <rect x="3" y="7" width="10" height="7" rx="1.5" />
                            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
                          </svg>
                          own key
                        </span>
                      </div>
                    </div>
                    <div className="hv-mini-foot">
                      <span>Stops at the first match</span>
                      <span>2–10 providers</span>
                    </div>
                  </div>
                </div>
                <div className="step-copy">
                  <span className="step-num">02</span>
                  <h3>Bring your list and your keys</h3>
                  <p>
                    Import a CSV or sync HubSpot contacts, then add your own API
                    keys. Set up a waterfall column and arrange your providers
                    in the order each row should try them.
                  </p>
                </div>
              </li>
              <li className="step">
                <div
                  className="step-visual"
                  aria-label="Bulk-run preview with selected rows to confirm"
                >
                  <div className="mini hv-mini hiw-visual-bulk">
                    <div className="mini-head">
                      <b>Bulk-run preview</b>
                      <span>3 selected</span>
                    </div>
                    <div className="mini-rows">
                      <div
                        className="mini-row on"
                        style={{ gridTemplateColumns: '14px 1fr auto' }}
                      >
                        <span className="box on"></span>
                        <span className="c">Northwind Labs</span>
                        <span className="v">will run</span>
                      </div>
                      <div
                        className="mini-row on"
                        style={{ gridTemplateColumns: '14px 1fr auto' }}
                      >
                        <span className="box on"></span>
                        <span className="c">Harbor Works</span>
                        <span className="v">will run</span>
                      </div>
                      <div
                        className="mini-row hv-quiet"
                        style={{ gridTemplateColumns: '14px 1fr auto' }}
                      >
                        <span className="box"></span>
                        <span className="c">Fieldnote</span>
                        <span className="v">not selected</span>
                      </div>
                      <div
                        className="mini-row on"
                        style={{ gridTemplateColumns: '14px 1fr auto' }}
                      >
                        <span className="box on"></span>
                        <span className="c">Arc &amp; Oak</span>
                        <span className="v">will run</span>
                      </div>
                      <div
                        className="mini-row hv-quiet"
                        style={{ gridTemplateColumns: '14px 1fr auto' }}
                      >
                        <span className="box"></span>
                        <span className="c">Lumen Supply</span>
                        <span className="v">not selected</span>
                      </div>
                    </div>
                    <div className="hv-mini-foot hv-mini-actions">
                      <span className="hv-chip">Confirm run</span>
                      <span className="hv-chip">Cancel</span>
                      <span className="hv-foot-note">Nothing run yet</span>
                    </div>
                  </div>
                </div>
                <div className="step-copy">
                  <span className="step-num">03</span>
                  <h3>Preview before you run</h3>
                  <p>
                    Test the enrichment on 5 rows and check the results. Then
                    preview a bulk run over selected rows or a saved view, and
                    confirm it when you&apos;re ready.
                  </p>
                </div>
              </li>
              <li className="step">
                <div
                  className="step-visual"
                  aria-label="Published React Flow workflow with connected nodes"
                >
                  <div className="mini hv-mini hiw-visual-flow">
                    <div className="mini-head">
                      <b>Workflow</b>
                      <span>published · v3</span>
                    </div>
                    <div className="flow-mini hv-flow-status">
                      <div className="node">
                        <span>New table row</span>
                        <small className="ok">ok</small>
                      </div>
                      <div className="node active">
                        <span>Enrich work email</span>
                        <small className="ok">ok</small>
                      </div>
                      <div className="node">
                        <span>Has email?</span>
                        <small className="ok">passed</small>
                      </div>
                      <div className="node">
                        <span>Send webhook</span>
                        <small className="ok">delivered</small>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="step-copy">
                  <span className="step-num">04</span>
                  <h3>Publish a workflow</h3>
                  <p>
                    Connect a table-row trigger to enrichments, filters, and
                    webhooks on the React Flow canvas. Once you&apos;ve
                    simulated the draft, publish it and inspect each run there.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section id="promise-strip" data-flow="center" data-bg="background">
          <div className="container">
            <ul className="promises" data-reveal-row="">
              <li className="promise">
                <span className="step-num">01</span>
                <h3>MIT-licensed and forkable</h3>
                <p>Fork the whole repository and modify it as you like.</p>
              </li>
              <li className="promise">
                <span className="step-num">02</span>
                <h3>Zero platform credits or Actions</h3>
                <p>
                  BYOK Table has no usage billing. Your API providers bill you
                  directly.
                </p>
              </li>
              <li className="promise">
                <span className="step-num">03</span>
                <h3>No account or Docker required</h3>
                <p>Runs locally with Node.js and a single SQLite file.</p>
              </li>
              <li className="promise">
                <span className="step-num">04</span>
                <h3>Keys encrypted per workspace</h3>
                <p>
                  Provider credentials stay encrypted on the machine or server
                  where you host BYOK Table.
                </p>
              </li>
            </ul>
          </div>
        </section>

        <section
          id="features"
          className="section"
          data-flow="visual-right"
          data-bg="surface"
        >
          <div className="container">
            <div className="section-head" data-reveal="">
              <h2>Replace the enrichment scripts, keep your own APIs</h2>
            </div>
            <div className="chapters">
              <article className="chapter">
                <div className="chapter-copy" data-reveal="">
                  <div className="chapter-num">
                    <span>Enrichment Grid &amp; Waterfalls</span>
                    <i></i>
                  </div>
                  <h3>
                    <b className="h3-num">01 · </b>An editable grid for
                    everything your APIs return
                  </h3>
                  <p className="chapter-sub">
                    Edit typed cells directly in the virtualized grid: text,
                    numbers, booleans, timestamps, and JSON. Keep up to 100
                    tables per workspace and 256 columns per table.
                  </p>
                  <ul className="points">
                    <li>
                      <strong>Waterfalls:</strong> Each row tries 2 to 10 HTTP
                      providers in your order and stops at the first match. You
                      can compare provider hit rates and, after 20 attempts per
                      provider, get a suggested order.
                    </li>
                    <li>
                      <strong>Built-in connectors:</strong> Start with seven:
                      Hunter, HubSpot, OpenAI, Anthropic, OpenRouter, a generic
                      HTTPS API connector, and Demo data. Add another provider
                      with an HTTPS lookup or prefill one from an OpenAPI
                      document.
                    </li>
                    <li>
                      <strong>Formulas:</strong> Combine columns and pull values
                      out of JSON with 12 formula functions. Dependent formulas
                      recompute when their inputs change.
                    </li>
                    <li>
                      <strong>Saved views:</strong> Filter and sort rows into a
                      view, then enrich only that view or export it to CSV.
                    </li>
                    <li>
                      <strong>Cell history:</strong> See earlier runs of an
                      enrichment cell with their tokens, latency, and errors. If
                      a rerun made things worse, restore a previous successful
                      value.
                    </li>
                  </ul>
                </div>
                <figure
                  className="chapter-visual"
                  aria-label="Grid beside waterfall settings and cell history"
                >
                  <div className="product hv feat-visual-grid">
                    <div className="product-head">
                      <span className="product-title">Target accounts</span>
                      <span className="product-meta">
                        Saved view · All rows
                      </span>
                      <div className="tabs">
                        <span className="current">Grid</span>
                        <span>Workflow</span>
                      </div>
                    </div>
                    <div className="split-2">
                      <table className="grid">
                        <colgroup>
                          <col style={{ width: '36px' }} />
                          <col />
                          <col style={{ width: '52%' }} />
                        </colgroup>
                        <thead>
                          <tr>
                            <th className="idx">#</th>
                            <th>Company</th>
                            <th className="wf">Work email</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="hv-quiet">
                            <td className="idx">1</td>
                            <td className="company">Northwind Labs</td>
                            <td className="mono wf">
                              <span className="email">
                                alice@northwind.example
                              </span>
                              <span className="source">Hunter</span>
                            </td>
                          </tr>
                          <tr>
                            <td className="idx">2</td>
                            <td className="company">Harbor Works</td>
                            <td className="mono wf selected">
                              <span className="email">
                                sam@harborworks.example
                              </span>
                              <span className="source">Demo</span>
                            </td>
                          </tr>
                          <tr className="hv-quiet">
                            <td className="idx">3</td>
                            <td className="company">Fieldnote</td>
                            <td className="mono wf">
                              <span className="email">
                                maya@fieldnote.example
                              </span>
                              <span className="source">Hunter</span>
                            </td>
                          </tr>
                          <tr className="hv-quiet">
                            <td className="idx">4</td>
                            <td className="company">Arc &amp; Oak</td>
                            <td className="mono wf">
                              <span className="email">
                                leo@arcandoak.example
                              </span>
                              <span className="source">Demo</span>
                            </td>
                          </tr>
                          <tr className="hv-quiet">
                            <td className="idx">5</td>
                            <td className="company">Lumen Supply</td>
                            <td className="mono wf">
                              <span className="email">
                                iris@lumensupply.example
                              </span>
                              <span className="source">Hunter</span>
                            </td>
                          </tr>
                          <tr className="hv-quiet">
                            <td className="idx">6</td>
                            <td className="company">Parallel Studio</td>
                            <td className="mono wf">
                              <span className="email">
                                noah@parallel.example
                              </span>
                              <span className="source">Hunter</span>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                      <div className="side">
                        <p className="aside-kicker">Waterfall column</p>
                        <p className="panel-title">Work email</p>
                        <ol className="providers">
                          <li className="provider">
                            <span className="provider-index">01</span>
                            <span className="provider-name">Hunter</span>
                            <span className="provider-state">No match</span>
                          </li>
                          <li className="provider">
                            <span className="provider-index">02</span>
                            <span className="provider-name">Demo</span>
                            <span className="provider-state ok">✓ Found</span>
                          </li>
                          <li className="provider hv-quiet">
                            <span className="provider-index">03</span>
                            <span className="provider-name">HTTPS lookup</span>
                            <span className="provider-state">Skipped</span>
                          </li>
                        </ol>
                        <div className="history">
                          <span className="label">Cell history · row 2</span>
                          <div className="hist feat-visual-hist">
                            <b>Demo · found</b>
                            <span className="ok">412 ms</span>
                          </div>
                          <div className="hist feat-visual-hist">
                            <b>Hunter · no match</b>
                            <span>388 ms</span>
                          </div>
                          <div className="hist feat-visual-hist">
                            <b>Earlier rerun</b>
                            <span className="err">error</span>
                          </div>
                          <div className="feat-visual-restore">
                            <span className="hv-chip">
                              Restore earlier value
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="product-foot">
                      <span>
                        <i className="dot"></i>6 of 6 enriched
                      </span>
                      <span>Typed cells · JSON · formulas</span>
                    </div>
                  </div>
                </figure>
              </article>

              <article className="chapter flip">
                <div className="chapter-copy" data-reveal="">
                  <div className="chapter-num">
                    <span>Preview Before You Spend</span>
                    <i></i>
                  </div>
                  <h3>
                    <b className="h3-num">02 · </b>Preview before you spend
                  </h3>
                  <p className="chapter-sub">
                    Enrichment runs manually by default. You can opt in to rerun
                    it when input columns change.
                  </p>
                  <ul className="points">
                    <li>
                      <strong>Run one cell, a sample, or many rows:</strong>{' '}
                      Test 5 rows first, then preview a bulk run over selected
                      rows or a saved view. You can cancel any remaining work
                      after the run starts.
                    </li>
                    <li>
                      <strong>&apos;Only run if&apos; conditions:</strong> Skip
                      rows before any provider call, for example rows with an
                      empty domain.
                    </li>
                    <li>
                      <strong>Simulation:</strong> Run a draft workflow on up to
                      20 sample rows, with synthetic enrichment outputs if you
                      want. Simulation makes zero provider calls and sends no
                      webhooks.
                    </li>
                    <li>
                      <strong>Budgets and ceilings:</strong> Set daily or
                      monthly request and token limits for each provider. The
                      worker checks them before calling that provider.
                    </li>
                  </ul>
                </div>
                <figure
                  className="chapter-visual"
                  aria-label="Bulk-run preview and per-provider usage limits"
                >
                  <div
                    className="product hv feat-visual-limits"
                    data-play-in-view=""
                  >
                    <div className="product-head">
                      <span className="product-title">Bulk-run preview</span>
                      <span className="product-meta">
                        Saved view · Has domain
                      </span>
                      <div className="tabs">
                        <span className="current">Preview</span>
                      </div>
                    </div>
                    <div className="split-2">
                      <div>
                        <table className="grid">
                          <colgroup>
                            <col style={{ width: '40px' }} />
                            <col />
                            <col style={{ width: '42%' }} />
                          </colgroup>
                          <thead>
                            <tr>
                              <th className="idx"></th>
                              <th>Company</th>
                              <th>Work email</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td className="idx">
                                <span className="box on"></span>
                              </td>
                              <td className="company">Northwind Labs</td>
                              <td className="feat-visual-state">
                                <span className="hv-swap">
                                  <span
                                    className="pending l-before rm-hide"
                                    data-anim=""
                                  >
                                    will run
                                  </span>
                                  <span
                                    className="pending ok l-done rm-show"
                                    data-anim=""
                                  >
                                    matched · Hunter
                                  </span>
                                </span>
                              </td>
                            </tr>
                            <tr>
                              <td className="idx">
                                <span className="box on"></span>
                              </td>
                              <td className="company">Harbor Works</td>
                              <td className="feat-visual-state">
                                <span className="hv-swap">
                                  <span
                                    className="pending l-before rm-hide"
                                    data-anim=""
                                  >
                                    will run
                                  </span>
                                  <span
                                    className="pending ok l-done rm-show"
                                    data-anim=""
                                  >
                                    matched · Demo
                                  </span>
                                </span>
                              </td>
                            </tr>
                            <tr className="hv-quiet">
                              <td className="idx">
                                <span className="box"></span>
                              </td>
                              <td className="company">Fieldnote</td>
                              <td className="pending">skipped · no domain</td>
                            </tr>
                            <tr>
                              <td className="idx">
                                <span className="box on"></span>
                              </td>
                              <td className="company">Arc &amp; Oak</td>
                              <td className="feat-visual-state">
                                <span className="hv-swap">
                                  <span
                                    className="pending l-before l-hold rm-hide"
                                    data-anim=""
                                  >
                                    will run
                                  </span>
                                  <span
                                    className="pending warn l-paused rm-show"
                                    data-anim=""
                                  >
                                    paused · at limit
                                  </span>
                                </span>
                              </td>
                            </tr>
                            <tr>
                              <td className="idx">
                                <span className="box on"></span>
                              </td>
                              <td className="company">Lumen Supply</td>
                              <td className="feat-visual-state">
                                <span className="hv-swap">
                                  <span
                                    className="pending l-before l-hold rm-hide"
                                    data-anim=""
                                  >
                                    will run
                                  </span>
                                  <span
                                    className="pending l-paused rm-show"
                                    data-anim=""
                                  >
                                    not called
                                  </span>
                                </span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                        <div className="preview-actions">
                          <span className="chip-btn main">Confirm run</span>
                          <span className="chip-btn">Cancel</span>
                        </div>
                      </div>
                      <div className="side" style={{ padding: '0' }}>
                        <div className="side-block">
                          <span className="label">Provider limits · daily</span>
                          <div
                            className="kv feat-visual-kv"
                            style={{ marginTop: '8px' }}
                          >
                            <span>Hunter requests</span>
                            <span className="hv-swap kv-swap">
                              <b
                                className="l-count-before l-hold rm-hide"
                                data-anim=""
                              >
                                312 / 1,000
                              </b>
                              <b
                                className="warn l-count-cap rm-show"
                                data-anim=""
                              >
                                1,000 / 1,000
                              </b>
                            </span>
                          </div>
                          <div className="meter feat-visual-meter">
                            <i className="l-meter" data-anim=""></i>
                            <i
                              className="l-meter l-meter-cap rm-show"
                              data-anim=""
                              aria-hidden="true"
                            ></i>
                          </div>
                          <div className="kv" style={{ marginTop: '10px' }}>
                            <span>OpenAI tokens</span>
                            <b>48k / 200k</b>
                          </div>
                          <div className="meter">
                            <i style={{ width: '24%' }}></i>
                          </div>
                          <p className="feat-visual-capnote">
                            <span className="hv-swap">
                              <span
                                className="l-note-before rm-hide"
                                data-anim=""
                              >
                                Checked before each provider call
                              </span>
                              <span
                                className="warn l-note-cap rm-show"
                                data-anim=""
                              >
                                Paused at the daily request limit
                              </span>
                            </span>
                          </p>
                        </div>
                        <div className="side-block">
                          <span className="label">Sample test</span>
                          <div className="kv" style={{ marginTop: '8px' }}>
                            <span>Rows tested</span>
                            <b>5</b>
                          </div>
                          <div className="kv">
                            <span>Simulation</span>
                            <b>0 calls</b>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="product-foot">
                      <span className="hv-swap foot-swap">
                        <span className="l-foot-before rm-hide" data-anim="">
                          <i className="dot warn"></i>Nothing has run yet · 4
                          rows to confirm
                        </span>
                        <span className="l-foot-cap rm-show" data-anim="">
                          <i className="dot warn"></i>Paused at limit · 2
                          matched · 2 not called
                        </span>
                      </span>
                      <span>Request &amp; token limits</span>
                    </div>
                  </div>
                </figure>
              </article>

              <article className="chapter">
                <div className="chapter-copy" data-reveal="">
                  <div className="chapter-num">
                    <span>Visual Workflows &amp; Durable Runs</span>
                    <i></i>
                  </div>
                  <h3>
                    <b className="h3-num">03 · </b>Draw the workflow, then
                    inspect every run
                  </h3>
                  <p className="chapter-sub">
                    Build workflows in the React Flow editor with five node
                    types: table-row triggers, column enrichments, filters,
                    table writes, and webhooks.
                  </p>
                  <ul className="points">
                    <li>
                      <strong>Drafts and published versions:</strong> Save an
                      unfinished draft and come back to it later. You&apos;ll
                      see any validation errors before publishing, and each
                      published version is immutable.
                    </li>
                    <li>
                      <strong>Durable runs:</strong> A TypeScript worker records
                      every run and step in SQLite and retries steps. This
                      history survives restarts, and you can overlay a past run
                      on the canvas to inspect it.
                    </li>
                    <li>
                      <strong>Scheduled sources and HubSpot sync:</strong> Pull
                      HTTPS JSON data on a schedule or sync changed HubSpot
                      contacts. Preview which HubSpot properties will change
                      before writing columns back.
                    </li>
                    <li>
                      <strong>Signed webhooks:</strong> Send a row to your own
                      endpoint manually or once it settles, and review delivery
                      and retry history.
                    </li>
                  </ul>
                </div>
                <figure
                  className="chapter-visual"
                  aria-label="React Flow canvas with a past run overlaid"
                >
                  <div
                    className="product hv feat-visual-run"
                    data-play-in-view=""
                  >
                    <div className="product-head">
                      <span className="product-title">Enrich new accounts</span>
                      <span className="product-meta">published · v3</span>
                      <div className="tabs">
                        <span>Grid</span>
                        <span className="current">Workflow</span>
                      </div>
                    </div>
                    <div className="canvas">
                      <span className="run-tag hv-swap run-swap">
                        <span className="r-tag-live rm-hide" data-anim="">
                          Run #128 · running
                        </span>
                        <span className="r-tag-done rm-show" data-anim="">
                          Run #128 · completed
                        </span>
                      </span>
                      <div className="wf-flow">
                        <div className="fnode feat-visual-node">
                          <span
                            className="r-ring n1"
                            data-anim=""
                            aria-hidden="true"
                          ></span>
                          <span className="k">Trigger</span>
                          <span className="t">New table row</span>
                          <span className="s">
                            <span>Target accounts</span>
                            <span
                              className="ok r-ok n1-ok rm-show"
                              data-anim=""
                            >
                              ok
                            </span>
                          </span>
                        </div>
                        <div className="wf-line"></div>
                        <div className="fnode feat-visual-node">
                          <span
                            className="r-ring n2"
                            data-anim=""
                            aria-hidden="true"
                          ></span>
                          <span className="k">Enrichment</span>
                          <span className="t">Work email waterfall</span>
                          <span className="s">
                            <span>2 providers tried</span>
                            <span
                              className="ok r-ok n2-ok rm-show"
                              data-anim=""
                            >
                              ok
                            </span>
                          </span>
                        </div>
                        <div className="wf-line"></div>
                        <div className="wf-branch">
                          <div className="wf-col">
                            <div className="fnode feat-visual-node">
                              <span
                                className="r-ring n3"
                                data-anim=""
                                aria-hidden="true"
                              ></span>
                              <span className="k">Filter</span>
                              <span className="t">Has email?</span>
                              <span className="s">
                                <span>passed</span>
                                <span
                                  className="ok r-ok n3-ok rm-show"
                                  data-anim=""
                                >
                                  ok
                                </span>
                              </span>
                            </div>
                            <div className="wf-line"></div>
                            <div className="fnode feat-visual-node">
                              <span
                                className="r-ring n4"
                                data-anim=""
                                aria-hidden="true"
                              ></span>
                              <span className="k">Webhook</span>
                              <span className="t">Send webhook</span>
                              <span className="s">
                                <span>delivered</span>
                                <span
                                  className="ok r-ok n4-ok rm-show"
                                  data-anim=""
                                >
                                  ok
                                </span>
                              </span>
                            </div>
                          </div>
                          <div className="wf-col">
                            <div className="fnode feat-visual-node">
                              <span
                                className="r-ring n3b"
                                data-anim=""
                                aria-hidden="true"
                              ></span>
                              <span className="k">Table write</span>
                              <span className="t">Write to Enriched</span>
                              <span className="s">
                                <span>1 row</span>
                                <span
                                  className="ok r-ok n3b-ok rm-show"
                                  data-anim=""
                                >
                                  ok
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                      <ol
                        className="feat-visual-log"
                        aria-label="Run steps recorded in SQLite"
                      >
                        <li className="r-log l1 rm-show" data-anim="">
                          <span className="n">01</span>
                          <span>New table row</span>
                          <span className="ok">ok</span>
                        </li>
                        <li className="r-log l2 rm-show" data-anim="">
                          <span className="n">02</span>
                          <span>Waterfall</span>
                          <span className="ok">ok</span>
                        </li>
                        <li className="r-log l3 rm-show" data-anim="">
                          <span className="n">03</span>
                          <span>Has email?</span>
                          <span className="ok">ok</span>
                        </li>
                        <li className="r-log l4 rm-show" data-anim="">
                          <span className="n">04</span>
                          <span>Webhook</span>
                          <span className="ok">ok</span>
                        </li>
                      </ol>
                    </div>
                    <div className="product-foot">
                      <span>
                        <i className="dot"></i>Steps recorded in SQLite
                      </span>
                      <span>Webhook · delivered</span>
                    </div>
                  </div>
                </figure>
              </article>

              <article className="chapter flip">
                <div className="chapter-copy" data-reveal="">
                  <div className="chapter-num">
                    <span>Local-First, Forkable &amp; Agent-Ready</span>
                    <i></i>
                  </div>
                  <h3>
                    <b className="h3-num">04 · </b>One SQLite file, and you can
                    fork all of it
                  </h3>
                  <p className="chapter-sub">
                    By default, you store your tables, workflows, credentials,
                    and run history in a single local SQLite file. You can run
                    it without creating an account, installing Docker, or
                    setting up a separate database server.
                  </p>
                  <ul className="points">
                    <li>
                      <strong>Optional deployment:</strong> If you need a
                      different setup, run the app and worker with Docker
                      Compose or install the Helm chart on Kubernetes. You can
                      also add Hatchet for scheduling, ClickHouse for analytics,
                      and the Airbyte destination for importing data.
                    </li>
                    <li>
                      <strong>Connector SDK:</strong> Write your own connector
                      with typed inputs, outputs, and credentials. Optionally
                      run signed community connectors in the isolated
                      Rust/Wasmtime runner.
                    </li>
                    <li>
                      <strong>MCP server and CLI:</strong> Your coding agent
                      gets 15 MCP tools to read rows, run enrichment, and check
                      usage. The CLI also shows a preview and asks before
                      starting an enrichment run. An agent must confirm the
                      previewed rows before a bulk run, and it&apos;s subject to
                      the same request and token limits as the UI.
                    </li>
                  </ul>
                </div>
                <figure
                  className="chapter-visual"
                  aria-label="Local workspace tables alongside CLI run preview"
                >
                  <div className="product hv feat-visual-local">
                    <div className="product-head">
                      <span className="product-title">Local workspace</span>
                      <span className="file-tag">byok-table.sqlite</span>
                      <div className="tabs">
                        <span className="current">Grid</span>
                        <span>Workflow</span>
                      </div>
                    </div>
                    <div className="local-body">
                      <div className="local-side">
                        <ul className="tables">
                          <li className="on">
                            Target accounts <span>6</span>
                          </li>
                          <li>
                            Enriched <span>4</span>
                          </li>
                          <li>
                            HubSpot contacts <span>0</span>
                          </li>
                          <li>
                            Run history <span>128</span>
                          </li>
                        </ul>
                        <div className="feat-visual-mcp">
                          <span className="label">MCP</span>
                          <span className="hv-badge">15 tools</span>
                        </div>
                      </div>
                      <div className="local-main">
                        <table className="grid">
                          <colgroup>
                            <col style={{ width: '36px' }} />
                            <col />
                            <col style={{ width: '58%' }} />
                          </colgroup>
                          <thead>
                            <tr>
                              <th className="idx">#</th>
                              <th>Company</th>
                              <th className="wf">Work email</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr className="hv-quiet">
                              <td className="idx">1</td>
                              <td className="company">Northwind Labs</td>
                              <td className="mono wf">
                                <span className="email">
                                  alice@northwind.example
                                </span>
                                <span className="source">Hunter</span>
                              </td>
                            </tr>
                            <tr className="hv-quiet">
                              <td className="idx">2</td>
                              <td className="company">Harbor Works</td>
                              <td className="mono wf">
                                <span className="email">
                                  sam@harborworks.example
                                </span>
                                <span className="source">Demo</span>
                              </td>
                            </tr>
                            <tr className="hv-quiet">
                              <td className="idx">3</td>
                              <td className="company">Fieldnote</td>
                              <td className="mono wf">
                                <span className="email">
                                  maya@fieldnote.example
                                </span>
                                <span className="source">Hunter</span>
                              </td>
                            </tr>
                            <tr className="hv-quiet">
                              <td className="idx">4</td>
                              <td className="company">Arc &amp; Oak</td>
                              <td className="mono wf">
                                <span className="email">
                                  leo@arcandoak.example
                                </span>
                                <span className="source">Demo</span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                        <div className="term">
                          <div>
                            <span className="p">$</span> byok-table run --view
                            &quot;Has domain&quot;
                          </div>
                          <div>
                            <span className="k">Preview</span> 4 rows · Work
                            email
                          </div>
                          <div>
                            Start this run? [y/N]{' '}
                            <span className="feat-visual-wait">
                              waiting for confirmation
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="product-foot">
                      <span>
                        <i className="dot"></i>Single SQLite file
                      </span>
                      <span>CLI asks before a bulk run</span>
                    </div>
                  </div>
                </figure>
              </article>
            </div>

            <div className="cta-block">
              <div className="actions">
                <a
                  className="btn btn-main"
                  href="https://github.com/mherzog4/byok-table"
                >
                  Clone on GitHub
                </a>
                <a className="btn btn-secondary" href="#quick-start">
                  Quick start
                </a>
              </div>
              <p className="note">
                Start with the demo data. Add your keys when you&apos;re ready.
              </p>
            </div>
          </div>
        </section>

        <section
          id="comparison"
          className="section"
          data-flow="grid"
          data-bg="background"
        >
          <div className="container">
            <div className="section-head" data-reveal="">
              <h2>How it compares with your own enrichment scripts</h2>
              <p className="lede">
                In either case, you pay your providers directly. BYOK Table
                comes with the table and workflow tools already written.
              </p>
            </div>
            <div className="compare" data-reveal="">
              <table className="cmp">
                <colgroup>
                  <col style={{ width: '22%' }} />
                  <col style={{ width: '39%' }} />
                  <col style={{ width: '39%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th></th>
                    <th className="col-with">With BYOK Table</th>
                    <th>Without</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Reviewing results</th>
                    <td className="with">
                      <span className="cmp-label">With BYOK Table</span>Edit
                      rows in a typed grid, save filtered views, and open any
                      enriched cell&apos;s history.
                    </td>
                    <td className="without">
                      <span className="cmp-label">Without</span>Reviewing DIY
                      results usually means opening CSVs, searching terminal
                      logs, or building an interface yourself.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Provider fallbacks and retries</th>
                    <td className="with">
                      <span className="cmp-label">With BYOK Table</span>
                      Waterfalls move to the next provider on no match and retry
                      the current one when rate limited.
                    </td>
                    <td className="without">
                      <span className="cmp-label">Without</span>You write and
                      maintain the fallback order, rate-limit handling, and
                      retry logic yourself.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Testing and controlling usage</th>
                    <td className="with">
                      <span className="cmp-label">With BYOK Table</span>Test a
                      sample, preview bulk runs, simulate workflows, and set
                      request and token limits per provider.
                    </td>
                    <td className="without">
                      <span className="cmp-label">Without</span>You add a
                      dry-run mode and limits to your own scripts. On
                      credit-metered enrichment platforms, an unexpected rerun
                      can burn through your platform credits.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Interruptions</th>
                    <td className="with">
                      <span className="cmp-label">With BYOK Table</span>
                      Background workers record enrichment, imports, and
                      workflow steps in SQLite. Those records survive restarts.
                    </td>
                    <td className="without">
                      <span className="cmp-label">Without</span>You have to save
                      progress yourself if you want a script to recover after a
                      crash.
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Recurring workflows</th>
                    <td className="with">
                      <span className="cmp-label">With BYOK Table</span>Edit the
                      flow visually, publish immutable versions, and inspect
                      runs step by step.
                    </td>
                    <td className="without">
                      <span className="cmp-label">Without</span>You maintain a
                      separate workflow script or move the workflow into a
                      general automation tool.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="honest">
              BYOK Table supplies no data of its own. A hosted enrichment
              platform may suit you better if you need bundled data under one
              contract or shared workspaces for a team.
            </p>
          </div>
        </section>

        <section
          id="pricing"
          className="section"
          data-flow="center"
          data-bg="surface"
        >
          <div className="container">
            <div className="section-head" data-reveal="">
              <h2>Free software with no markup on your API calls</h2>
            </div>
            <div className="price-card" data-reveal="">
              <div className="price-top">
                <h3>BYOK Table</h3>
                <p className="price">Free forever, under the MIT license</p>
              </div>
              <ul className="price-list">
                <li>
                  <span className="tick" aria-hidden="true">
                    ✓
                  </span>
                  <span>
                    The full application, including workflows, the MCP server,
                    the CLI, and the connector SDK
                  </span>
                </li>
                <li>
                  <span className="tick" aria-hidden="true">
                    ✓
                  </span>
                  <span>No platform credits, Actions, or per-row markup</span>
                </li>
                <li>
                  <span className="tick" aria-hidden="true">
                    ✓
                  </span>
                  <span>
                    You pay each data and AI provider directly at raw API cost,
                    plus any infrastructure costs if you host BYOK Table on a
                    server
                  </span>
                </li>
                <li className="limit">
                  <span className="tick" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    Single-user workspace; HubSpot contacts are the only native
                    CRM integration
                  </span>
                </li>
              </ul>
              <div className="price-cta">
                <div className="actions">
                  <a
                    className="btn btn-main"
                    href="https://github.com/mherzog4/byok-table"
                  >
                    Clone on GitHub
                  </a>
                  <a className="btn btn-secondary" href="#quick-start">
                    Quick start
                  </a>
                </div>
                <p className="note">No credit card or account required.</p>
              </div>
            </div>
          </div>
        </section>

        <section
          id="faq"
          className="section"
          data-flow="visual-left"
          data-bg="background"
        >
          <div className="container">
            <div className="faq-layout">
              <h2 data-reveal="">Frequently asked questions</h2>
              <div className="faq-list" data-reveal="">
                <details open>
                  <summary>
                    What is waterfall enrichment, and how does it work?
                  </summary>
                  <p>
                    Waterfall enrichment tries your data providers in the order
                    you choose and stops at the first match. In BYOK Table, a
                    waterfall chains 2 to 10 HTTP providers. If a provider finds
                    no match, the next one runs. Rate limits retry the current
                    provider, while invalid input or provider errors stop the
                    run. You can see each provider&apos;s hit rate and reorder
                    providers for future runs.
                  </p>
                </details>
                <details>
                  <summary>
                    How much does it cost if I use my own API keys, and do I
                    need separate accounts with each data provider?
                  </summary>
                  <p>
                    BYOK Table is free, and you pay your data and AI providers
                    directly at their own rates. You need an account and
                    credentials for each provider you want to use, since no
                    provider data is bundled. BYOK Table adds no platform
                    credits, Actions, or per-row markup. You can start with the
                    built-in demo data before adding any keys.
                  </p>
                </details>
                <details>
                  <summary>
                    How can I keep an accidental re-run from burning through my
                    budget?
                  </summary>
                  <p>
                    Enrichment runs manually unless you opt in to reruns when
                    input columns change. Test on 5 rows, preview bulk runs, and
                    use &apos;Only run if&apos; conditions to skip rows before
                    any provider call. Set daily or monthly request and token
                    limits for each provider; these limit usage counts, not
                    dollar amounts. You can also cancel remaining work during a
                    run.
                  </p>
                </details>
                <details>
                  <summary>
                    Do I need Docker or a server to run it myself?
                  </summary>
                  <p>
                    No. Run BYOK Table on your own computer with Node.js 24.19
                    and npm 12. After cloning, <code>npm install</code> and{' '}
                    <code>npm run quickstart</code> start the app and worker,
                    create a local SQLite database, and add demo data. You
                    don&apos;t need an account. Docker Compose and a Kubernetes
                    Helm chart are optional if you want to host it elsewhere.
                  </p>
                </details>
                <details>
                  <summary>
                    Why use this instead of building and maintaining my own
                    enrichment scripts?
                  </summary>
                  <p>
                    BYOK Table already includes an editable grid, waterfall
                    retries, and a visual workflow editor, so you don&apos;t
                    have to write or maintain those yourself. Workers record
                    runs in SQLite and the run history survives restarts, so you
                    can inspect a failed cell instead of searching terminal
                    logs. It&apos;s MIT-licensed, and your coding agent can
                    still work with the same tables through MCP or the CLI.
                  </p>
                </details>
                <details>
                  <summary>
                    Can it handle thousands of accounts in one run?
                  </summary>
                  <p>
                    BYOK Table runs bulk enrichment through background workers
                    and imports CSV files up to 50 MiB. The grid loads rows a
                    page at a time. There are no published throughput benchmarks
                    yet, so start with a sample before running a large account
                    list, and account for your providers&apos; rate limits and
                    any request and token limits you&apos;ve set.
                  </p>
                </details>
                <details>
                  <summary>
                    Can I fork and modify it, and am I locked in to any
                    provider?
                  </summary>
                  <p>
                    Yes, you can fork and modify the whole repository under the
                    MIT license. BYOK Table doesn&apos;t require a particular
                    data or AI provider. You choose which credentials to add and
                    can revoke them, connect another HTTPS JSON endpoint, or
                    write a connector with the SDK. Your data stays in your
                    SQLite database, and you can export any table or saved view
                    to CSV.
                  </p>
                </details>
                <details>
                  <summary>
                    Can my team share it, and which CRMs does it work with?
                  </summary>
                  <p>
                    BYOK Table is a single-user workspace with no built-in
                    sign-in or multi-user accounts, so it isn&apos;t designed
                    for team sharing. HubSpot contacts are the only native CRM
                    integration: you can sync contacts and write mapped columns
                    back. For other systems, use HTTPS lookups, signed webhooks,
                    the push ingestion endpoint, or the optional Airbyte
                    destination.
                  </p>
                </details>
              </div>
            </div>
          </div>
        </section>

        <section
          id="final-cta"
          className="section"
          data-flow="center"
          data-bg="dark"
        >
          <div className="container">
            <div className="banner" data-reveal="">
              <h2>Run your first enrichment on your own computer</h2>
              <p className="lede">
                Clone BYOK Table and try the five demo rows. When you&apos;re
                ready, add your API keys and import your own accounts.
              </p>
              <div className="actions">
                <a
                  className="btn btn-main"
                  href="https://github.com/mherzog4/byok-table"
                >
                  Clone on GitHub
                </a>
                <a className="btn btn-secondary" href="#quick-start">
                  Quick start
                </a>
              </div>
              <p className="note">Free and MIT-licensed. No account needed.</p>
              <figure
                className="banner-figure"
                aria-label="Published workflow beside its enriched company table"
              >
                <div className="product hv cta-visual">
                  <div className="product-head">
                    <span className="product-title">Enriched companies</span>
                    <span className="product-meta">4 rows</span>
                    <div className="tabs">
                      <span className="current">Grid</span>
                      <span>Workflow</span>
                    </div>
                  </div>
                  <div className="split-final">
                    <table className="grid">
                      <colgroup>
                        <col style={{ width: '36px' }} />
                        <col />
                        <col style={{ width: '50%' }} />
                      </colgroup>
                      <thead>
                        <tr>
                          <th className="idx">#</th>
                          <th>Company</th>
                          <th className="wf">Work email</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="idx">1</td>
                          <td className="company">Northwind Labs</td>
                          <td className="mono wf">
                            <span className="email">
                              alice@northwind.example
                            </span>
                            <span className="source">Hunter</span>
                          </td>
                        </tr>
                        <tr>
                          <td className="idx">2</td>
                          <td className="company">Harbor Works</td>
                          <td className="mono wf">
                            <span className="email">
                              sam@harborworks.example
                            </span>
                            <span className="source">Demo</span>
                          </td>
                        </tr>
                        <tr>
                          <td className="idx">3</td>
                          <td className="company">Fieldnote</td>
                          <td className="mono wf">
                            <span className="email">
                              maya@fieldnote.example
                            </span>
                            <span className="source">Hunter</span>
                          </td>
                        </tr>
                        <tr>
                          <td className="idx">4</td>
                          <td className="company">Arc &amp; Oak</td>
                          <td className="mono wf">
                            <span className="email">leo@arcandoak.example</span>
                            <span className="source">Demo</span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <div className="canvas" style={{ minHeight: '300px' }}>
                      <span className="run-tag">published · v3</span>
                      <div
                        className="flow-mini hv-flow-status"
                        style={{ height: '100%' }}
                      >
                        <div className="node">
                          <span>New table row</span>
                          <small className="ok">ok</small>
                        </div>
                        <div className="node active">
                          <span>Enrich work email</span>
                          <small className="ok">ok</small>
                        </div>
                        <div className="node">
                          <span>Has email?</span>
                          <small className="ok">passed</small>
                        </div>
                        <div className="node">
                          <span>Write to Enriched</span>
                          <small className="ok">1 row</small>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="product-foot">
                    <span>
                      <i className="dot"></i>4 of 4 enriched
                    </span>
                    <span>Published workflow</span>
                  </div>
                </div>
              </figure>
            </div>
          </div>
        </section>
      </main>

      <footer id="footer">
        <div className="container foot">
          <span className="wordmark">BYOK Table</span>
          <div className="foot-links">
            <span className="built">
              Built by <a href="https://mattherzog.xyz">Matt Herzog</a>
            </span>
            <a href="#quick-start">Quick start</a>
            <a href="https://github.com/mherzog4/byok-table">
              GitHub repository
            </a>
            <a href="https://github.com/mherzog4/byok-table#readme">
              Documentation
            </a>
            <a href="https://github.com/mherzog4/byok-table/blob/main/LICENSE">
              MIT License
            </a>
            <a href="https://github.com/mherzog4/byok-table/blob/main/SECURITY.md">
              Security
            </a>
          </div>
          <span className="sr-only" aria-hidden="true">
            Built by [Matt Herzog](https://mattherzog.xyz) · [Quick
            start](#quick-start) · [GitHub
            repository](https://github.com/mherzog4/byok-table) ·
            [Documentation](https://github.com/mherzog4/byok-table#readme) ·
            [MIT
            License](https://github.com/mherzog4/byok-table/blob/main/LICENSE) ·
            [Security](https://github.com/mherzog4/byok-table/blob/main/SECURITY.md)
          </span>
        </div>
      </footer>
    </>
  );
}
