import CompactStatusButton from '../components/CompactStatusButton.jsx'
import { Copy, Eye, Send, Check } from 'lucide-react'
import { Badge } from './caseDetailControls.jsx'
import { DeleteIconButton, EditIconButton } from '../components/RowActionIconButton.jsx'
import { isSearchPushedToProvider } from './caseDetailPersistence.js'
import { searchExportIsAutomated } from './searchExportProviderCatalog.js'

const SEARCH_STATUS_OPTIONS = [
  { value: 'not performed', label: 'Not performed' },
  { value: 'performed', label: 'Performed' },
]
const DELIVERY_STATUS_OPTIONS = [...SEARCH_STATUS_OPTIONS, { value: 'not required', label: 'Not required' }]

export default function CaseDetailSearchesTab({
  isRequestor,
  openCreateSearch,
  canUseSearchAi,
  openSearchAiBuilder,
  navigate,
  caseId,
  searches,
  custodians,
  updateSearchStatus,
  openEditSearch,
  copySearch,
  searchExportProvider,
  searchExportProviderName,
  pushSearchToProvider,
  searchExportModal,
  removeSearch,
}) {
  const automatedSearchExport = searchExportIsAutomated(searchExportProvider)
  return (
<section className="card" style={{ padding: 12 }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0 }}>Searches</h3>
                {!isRequestor && (
                  <div className="row" style={{ gap: 8 }}>
                    <button className="btn secondary" type="button" onClick={openCreateSearch}>
                      New Search
                    </button>
                    {canUseSearchAi && (
                      <button className="btn secondary" type="button" onClick={openSearchAiBuilder}>
                        AI Powered Search Builder
                      </button>
                    )}
                  </div>
                )}
                {isRequestor && (
                  <button
                    className="btn secondary"
                    type="button"
                    onClick={() => navigate(`/requests?type=search&caseId=${caseId}`)}
                  >
                    Request New Search
                  </button>
                )}
              </div>
              <div className="table-scroll"><table className="table search-status-table">
                <thead>
                  <tr>
                    <th style={{ textAlign:'left', padding:8 }}>Name</th>
                    <th style={{ textAlign:'left', padding:8 }}>Custodians</th>
                    <th style={{ textAlign:'center', padding:8 }}>Search</th>
                    <th style={{ textAlign:'center', padding:8 }}>Export</th>
                    <th style={{ textAlign:'center', padding:8 }}>Delivery</th>
                    <th style={{ textAlign:'center', padding:8 }}>Criteria</th>
                    <th style={{ textAlign:'center', padding:8 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {searches.length ? searches.map(s => (
                    <tr key={s.id}>
                      <td style={{ padding:8, verticalAlign:'top' }}>
                        <div style={{whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'}}><span style={{whiteSpace:'nowrap'}}>{s.name}</span></div>
                      </td>
                      <td style={{ padding:8, verticalAlign:'top' }}>
                        <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                          {custodians
                            .filter(c => s.custodianIds.includes(c.id))
                            .map(c => <Badge key={c.id} variant="orange" compact>{c.email || '-'}</Badge>)}
                        </div>
                      </td>
                      {/* Status dropdowns */}
                      <td style={{ padding:8, verticalAlign:'top' }}>
                        <CompactStatusButton
                            value={s.status_search ?? s.status?.search ?? 'not performed'}
                            label={s.name + ' search status'}
                            options={SEARCH_STATUS_OPTIONS}
                            onChange={value => updateSearchStatus(s, 'search', value)}
                            readOnly={isRequestor}
                          />
                        </td>
                        <td style={{ padding:8, verticalAlign:'top' }}>
                        <div style={{ display:'grid', gap:6 }}>
                          <CompactStatusButton
                            value={s.status_export ?? s.status?.export ?? 'not performed'}
                            label={s.name + ' export status'}
                            options={SEARCH_STATUS_OPTIONS}
                            onChange={value => updateSearchStatus(s, 'export', value)}
                            readOnly={isRequestor}
                          />
                          {(s.status_export ?? s.status?.export ?? 'not performed') === 'performed' && s.export_without_consent ? (
                            <Badge variant="danger" compact>Exported without consent</Badge>
                          ) : null}
                        </div>
                        </td>
                        <td style={{ padding:8, verticalAlign:'top' }}>
                        <CompactStatusButton
                            value={s.status_delivery ?? s.status?.delivery ?? 'not performed'}
                            label={s.name + ' delivery status'}
                            options={DELIVERY_STATUS_OPTIONS}
                            onChange={value => updateSearchStatus(s, 'delivery', value)}
                            readOnly={isRequestor}
                          />
                      </td>
                      {/* criteria link */}
                      <td style={{ padding:8, verticalAlign:'top' }}>
                        <button type="button" className="icon-button row-action-icon" title="View search details" aria-label="View search details" onClick={() => openEditSearch(s)}>
                          <Eye size={16} aria-hidden="true" />
                        </button>
                      </td>
                      <td style={{ padding:8, textAlign:'right', verticalAlign:'top' }}>
                        {isRequestor ? (
                          <span style={{ color:'var(--muted)' }}>Read only</span>
                        ) : (
                          <div className="search-row-actions">
                            <EditIconButton label={'Edit ' + (s.name || 'search')} onClick={() => openEditSearch(s)} />
                            <button type="button" className="icon-button row-action-icon" title="Copy search" aria-label="Copy search" onClick={() => copySearch(s)}><Copy size={16} aria-hidden="true" /></button>
                            {automatedSearchExport && (
                              <button type="button" className="icon-button row-action-icon"
                                onClick={() => pushSearchToProvider(s)}
                                disabled={searchExportModal.busy || isSearchPushedToProvider(s)}
                                title={isSearchPushedToProvider(s) ? 'Search pushed' : searchExportModal.busy ? 'Pushing...' : 'Push to ' + searchExportProviderName}
                                aria-label={isSearchPushedToProvider(s) ? 'Search pushed' : 'Push to ' + searchExportProviderName}>
                                {isSearchPushedToProvider(s) ? <Check size={16} aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
                              </button>
                            )}
                            <DeleteIconButton label={'Remove ' + (s.name || 'search')} onClick={() => removeSearch(s.id)} />
                          </div>
                        )}
                      </td>
                    </tr>
                  )) : (
                    <tr><td style={{ padding:8 }} colSpan={7}><em>No searches yet.</em></td></tr>
                  )}
                </tbody>
              </table></div>
            </section>
  )
}
