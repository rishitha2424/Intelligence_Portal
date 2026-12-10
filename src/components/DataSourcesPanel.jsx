import { useState, useEffect, useRef } from 'react';
import {
  fetchSources,
  addListedSource,
  updateListedSource,
  deleteListedSource,
  uploadSourceFiles,
  updateUploadedFile,
  deleteUploadedFile,
  getFileViewUrl,
  getFileDownloadUrl
} from '../services/sourceStore.js';

const SECTION_OPTIONS = [
  { key: 'all', label: 'All Sections' },
  { key: 'countryProfile', label: '1. Country Profile' },
  { key: 'operatorProfile', label: '2. Operator Profile' },
  { key: 'financialProfile', label: '3. Financial Profile' },
  { key: 'productLandscape', label: '4. Product Landscape' },
  { key: 'rfpsAndTickets', label: '5. RFPs & Tickets' },
  { key: 'finalStrategies', label: '6. Final Strategies' },
  { key: 'roadmap2027', label: '7. 2027 Roadmap' },
  { key: 'supportPlan', label: '8. Support Plan' }
];

const SECTION_LABEL_MAP = Object.fromEntries(SECTION_OPTIONS.map(o => [o.key, o.label]));

function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
}

export default function DataSourcesPanel({ isOpen, sectionFilter = 'all', onChangeFilter, onClose, canEdit = true, portalStats = null }) {
  const [listedSources, setListedSources] = useState([]);
  const [files, setFiles] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  // Part A: Add / Edit listed source state
  const [addingListed, setAddingListed] = useState(false);
  const [editingListedId, setEditingListedId] = useState(null);
  const [listedDraft, setListedDraft] = useState({ field: '', source: '', edition: '', url: '', section: 'all' });

  // Part B: Upload & drag-drop state
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadDefaultTag, setUploadDefaultTag] = useState(sectionFilter || 'all');
  const [previewFile, setPreviewFile] = useState(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const [editingFileId, setEditingFileId] = useState(null);
  const [fileDraft, setFileDraft] = useState({ linkedTo: 'all', note: '' });
  const [trackedFilter, setTrackedFilter] = useState(sectionFilter || 'all');
  const [trackedOpen, setTrackedOpen] = useState(false);
  const fileInputRef = useRef(null);

  if (trackedFilter !== (sectionFilter || 'all')) {
    setTrackedFilter(sectionFilter || 'all');
    setUploadDefaultTag(sectionFilter || 'all');
  }
  if (trackedOpen !== isOpen) {
    setTrackedOpen(isOpen);
    if (isOpen) {
      setUploadDefaultTag(sectionFilter || 'all');
      setPreviewFile(null);
      setConfirmRemoveId(null);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchSources()
      .then(data => {
        if (!active) return;
        setListedSources(data.listedSources || []);
        setFiles(data.files || []);
        setErrorMsg('');
      })
      .catch(err => {
        if (active) setErrorMsg(err.message || 'Failed to load data sources');
      });
    return () => { active = false; };
  }, [isOpen]);

  if (!isOpen) return null;

  const activeFilter = sectionFilter || 'all';
  const filteredListed = activeFilter === 'all'
    ? listedSources
    : listedSources.filter(s => s.section === activeFilter || s.section === 'all');

  const filteredFiles = activeFilter === 'all'
    ? files
    : files.filter(f => f.linkedTo === activeFilter || !f.linkedTo || f.linkedTo === 'all');

  // Part A handlers
  const handleStartAddListed = () => {
    setEditingListedId(null);
    setListedDraft({ field: '', source: '', edition: '', url: '', section: activeFilter });
    setAddingListed(true);
  };

  const handleStartEditListed = (item) => {
    setAddingListed(false);
    setEditingListedId(item.id);
    setListedDraft({
      field: item.field || '',
      source: item.source || '',
      edition: item.edition || '',
      url: item.url || '',
      section: item.section || 'all'
    });
  };

  const handleSaveListed = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      if (editingListedId) {
        const updated = await updateListedSource(editingListedId, listedDraft);
        setListedSources(prev => prev.map(s => (s.id === editingListedId ? updated : s)));
        setEditingListedId(null);
      } else {
        const created = await addListedSource(listedDraft);
        setListedSources(prev => [...prev, created]);
        setAddingListed(false);
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteListed = async (id) => {
    setErrorMsg('');
    try {
      await deleteListedSource(id);
      setListedSources(prev => prev.filter(s => s.id !== id));
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  // Part B handlers
  const handleUploadSelected = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg('');
    setIsUploading(true);
    try {
      const res = await uploadSourceFiles(fileList, {
        linkedTo: uploadDefaultTag || activeFilter || 'all',
        note: ''
      });
      setFiles(prev => [...(res.files || []), ...prev]);
    } catch (err) {
      setErrorMsg(err.message || 'Upload failed.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer?.files?.length) {
      handleUploadSelected(e.dataTransfer.files);
    }
  };

  const handleStartEditFile = (file) => {
    setEditingFileId(file.id);
    setFileDraft({ linkedTo: file.linkedTo || 'all', note: file.note || '' });
  };

  const handleSaveFileMeta = async (id) => {
    setErrorMsg('');
    try {
      const updated = await updateUploadedFile(id, fileDraft);
      setFiles(prev => prev.map(f => (f.id === id ? updated : f)));
      setEditingFileId(null);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleConfirmRemoveFile = async (id) => {
    setErrorMsg('');
    try {
      await deleteUploadedFile(id);
      setFiles(prev => prev.filter(f => f.id !== id));
      setConfirmRemoveId(null);
      if (previewFile?.id === id) setPreviewFile(null);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="ds-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="ds-drawer" role="dialog" aria-label="Data Sources">
        {/* Header */}
        <div className="ds-header">
          <div>
            <h2 className="ds-title">Data Sources & Shared Attachments</h2>
            <div className="ds-subtitle">
              {canEdit
                ? 'Shared reference directory and uploaded documents visible to everyone in the portal.'
                : 'Read-only view — Data Sources are visible to you and managed by Management/Admins.'}
            </div>
          </div>
          <button type="button" className="ds-close-btn" onClick={onClose} title="Close Data Sources">
            ✕
          </button>
        </div>

        {/* Section Filter Bar + Portal Totals on Single Row */}
        <div className="ds-filter-bar">
          <div className="ds-filter-controls">
            <span className="ds-filter-label">Filter by section:</span>
            <select
              className="p27-input ds-filter-select"
              value={activeFilter}
              onChange={e => onChangeFilter && onChangeFilter(e.target.value)}
            >
              {SECTION_OPTIONS.map(opt => (
                <option key={opt.key} value={opt.key}>{opt.label}</option>
              ))}
            </select>
            {activeFilter !== 'all' && (
              <button
                type="button"
                className="p27-btn p27-btn-xs p27-btn-ghost"
                onClick={() => onChangeFilter && onChangeFilter('all')}
              >
                Show All
              </button>
            )}
          </div>
          {portalStats && (
            <div className="ds-portal-stats" aria-label="Portal summary counts">
              <span className="ds-stat-pill">Countries <span>{portalStats.countries}</span></span>
              <span className="ds-stat-pill">Operators <span>{portalStats.operators}</span></span>
              <span className="ds-stat-pill">Regions <span>{portalStats.regions}</span></span>
              <span className="ds-stat-pill">KAMs <span>{portalStats.kams}</span></span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="ds-error-banner">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')}>✕</button>
          </div>
        )}

        <div className="ds-body">
          {/* PART A: LISTED SOURCES */}
          <div className="ds-section">
            <div className="ds-section-head">
              <h3>A. Listed Sources ({filteredListed.length})</h3>
              {canEdit && (
                <button type="button" className="p27-btn p27-btn-xs p27-btn-primary" onClick={handleStartAddListed}>
                  + Add Source
                </button>
              )}
            </div>

            {canEdit && (addingListed || editingListedId) && (
              <form className="ds-listed-form" onSubmit={handleSaveListed}>
                <div className="ds-form-grid">
                  <input
                    type="text"
                    required
                    placeholder="Field (e.g. 5G Penetration)"
                    className="p27-input"
                    value={listedDraft.field}
                    onChange={e => setListedDraft(d => ({ ...d, field: e.target.value }))}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Source (e.g. GSMA Intelligence)"
                    className="p27-input"
                    value={listedDraft.source}
                    onChange={e => setListedDraft(d => ({ ...d, source: e.target.value }))}
                  />
                  <input
                    type="text"
                    placeholder="Edition / date (e.g. Q4 2024)"
                    className="p27-input"
                    value={listedDraft.edition}
                    onChange={e => setListedDraft(d => ({ ...d, edition: e.target.value }))}
                  />
                  <input
                    type="url"
                    placeholder="Website link (https://...)"
                    className="p27-input"
                    value={listedDraft.url}
                    onChange={e => setListedDraft(d => ({ ...d, url: e.target.value }))}
                  />
                  <select
                    className="p27-input"
                    value={listedDraft.section}
                    onChange={e => setListedDraft(d => ({ ...d, section: e.target.value }))}
                  >
                    {SECTION_OPTIONS.map(opt => (
                      <option key={opt.key} value={opt.key}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div className="ds-form-actions">
                  <button
                    type="button"
                    className="p27-btn p27-btn-xs p27-btn-ghost"
                    onClick={() => { setAddingListed(false); setEditingListedId(null); }}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="p27-btn p27-btn-xs p27-btn-success">
                    {editingListedId ? 'Save Edit' : 'Add Entry'}
                  </button>
                </div>
              </form>
            )}

            <div className="ds-table-wrap">
              <table className="ds-table">
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Source</th>
                    <th>Edition / Date</th>
                    <th>Website Link</th>
                    {canEdit && <th style={{ width: '92px' }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredListed.map(item => (
                    <tr key={item.id}>
                      <td>
                        <div className="ds-cell-main">{item.field}</div>
                        <div className="ds-cell-tag">{SECTION_LABEL_MAP[item.section] || 'All Sections'}</div>
                      </td>
                      <td>{item.source}</td>
                      <td>{item.edition || '—'}</td>
                      <td>
                        {item.url ? (
                          <a href={item.url} target="_blank" rel="noopener noreferrer" className="ds-link">
                            Visit ↗
                          </a>
                        ) : (
                          <span className="p27-muted-note">—</span>
                        )}
                      </td>
                      {canEdit && (
                        <td>
                          <div className="ds-row-actions">
                            <button type="button" onClick={() => handleStartEditListed(item)}>Edit</button>
                            <button type="button" className="ds-del-btn" onClick={() => handleDeleteListed(item.id)}>✕</button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                  {filteredListed.length === 0 && (
                    <tr>
                      <td colSpan={canEdit ? 5 : 4} className="p27-muted-note" style={{ textAlign: 'center', padding: '14px' }}>
                        No listed sources match this section filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* PART B: UPLOADED FILES */}
          <div className="ds-section">
            <div className="ds-section-head">
              <h3>B. Uploaded Files ({filteredFiles.length})</h3>
              {canEdit && (
                <div className="ds-upload-controls">
                  <select
                    className="p27-input ds-tag-select"
                    value={uploadDefaultTag}
                    onChange={e => setUploadDefaultTag(e.target.value)}
                    title="Tag newly uploaded files with section"
                  >
                    {SECTION_OPTIONS.map(opt => (
                      <option key={opt.key} value={opt.key}>Tag: {opt.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="p27-btn p27-btn-xs p27-btn-primary"
                    disabled={isUploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {isUploading ? 'Uploading...' : '↑ Upload'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    style={{ display: 'none' }}
                    onChange={e => handleUploadSelected(e.target.files)}
                  />
                </div>
              )}
            </div>

            {/* Drag & Drop Zone */}
            {canEdit && (
              <div
                className={`ds-dropzone ${isDragging ? 'is-dragging' : ''}`}
                onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="ds-dropzone-text">
                  {isUploading
                    ? 'Uploading files securely (25 MB max per file)...'
                    : 'Drag & drop files here, or click Upload (PDF, Excel/CSV, JPG/PNG, Word, PowerPoint, text — up to 25 MB each)'}
                </div>
              </div>
            )}

            {/* Files List or Empty State */}
            {filteredFiles.length === 0 ? (
              <div className="ds-empty-files">
                No files uploaded yet. Drop a file here to attach your source.
              </div>
            ) : (
              <div className="ds-file-list">
                {filteredFiles.map(file => {
                  const isEditingThis = editingFileId === file.id;
                  const isConfirmingRemove = confirmRemoveId === file.id;
                  return (
                    <div key={file.id} className="ds-file-card">
                      <div className="ds-file-top">
                        <div className="ds-file-info">
                          <div className="ds-file-name" title={file.originalName}>{file.originalName}</div>
                          <div className="ds-file-meta">
                            <span className="ds-type-badge">{file.typeLabel || 'File'}</span>
                            <span>{formatBytes(file.size)}</span>
                            <span>•</span>
                            <span>Uploaded {formatDate(file.uploadedAt)}</span>
                            <span>•</span>
                            <span className="ds-linked-pill">
                              Linked to: {SECTION_LABEL_MAP[file.linkedTo] || file.linkedTo || 'All Sections'}
                            </span>
                          </div>
                        </div>

                        <div className="ds-file-actions">
                          {file.isPreviewable ? (
                            <button
                              type="button"
                              className="p27-btn p27-btn-xs p27-btn-primary"
                              onClick={() => setPreviewFile(file)}
                            >
                              Preview
                            </button>
                          ) : (
                            <span className="ds-download-only-tag" title="Non-previewable format — download only for security">
                              Download only
                            </span>
                          )}
                          <a
                            href={getFileDownloadUrl(file.id)}
                            className="p27-btn p27-btn-xs p27-btn-ghost"
                            download={file.originalName}
                          >
                            Download
                          </a>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                className="p27-btn p27-btn-xs p27-btn-ghost"
                                onClick={() => isEditingThis ? setEditingFileId(null) : handleStartEditFile(file)}
                              >
                                {isEditingThis ? 'Close' : 'Tag/Note'}
                              </button>
                              {!isConfirmingRemove ? (
                                <button
                                  type="button"
                                  className="p27-btn p27-btn-xs p27-btn-danger"
                                  onClick={() => setConfirmRemoveId(file.id)}
                                >
                                  Remove
                                </button>
                              ) : (
                                <div className="ds-confirm-group">
                                  <button
                                    type="button"
                                    className="p27-btn p27-btn-xs p27-btn-danger"
                                    onClick={() => handleConfirmRemoveFile(file.id)}
                                  >
                                    Confirm Remove
                                  </button>
                                  <button
                                    type="button"
                                    className="p27-btn p27-btn-xs p27-btn-ghost"
                                    onClick={() => setConfirmRemoveId(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {file.note && !isEditingThis && (
                        <div className="ds-file-note">Note: {file.note}</div>
                      )}

                      {canEdit && isEditingThis && (
                        <div className="ds-file-edit-row">
                          <select
                            className="p27-input"
                            value={fileDraft.linkedTo}
                            onChange={e => setFileDraft(d => ({ ...d, linkedTo: e.target.value }))}
                          >
                            {SECTION_OPTIONS.map(opt => (
                              <option key={opt.key} value={opt.key}>{opt.label}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            className="p27-input"
                            placeholder="Short note about this source..."
                            value={fileDraft.note}
                            onChange={e => setFileDraft(d => ({ ...d, note: e.target.value }))}
                          />
                          <button
                            type="button"
                            className="p27-btn p27-btn-xs p27-btn-success"
                            onClick={() => handleSaveFileMeta(file.id)}
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Inline Preview Modal for Verified Images & PDFs */}
        {previewFile && (
          <div className="ds-preview-overlay" onClick={e => e.target === e.currentTarget && setPreviewFile(null)}>
            <div className="ds-preview-modal">
              <div className="ds-preview-head">
                <strong>{previewFile.originalName}</strong>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <a
                    href={getFileDownloadUrl(previewFile.id)}
                    className="p27-btn p27-btn-xs p27-btn-ghost"
                    download={previewFile.originalName}
                  >
                    Download
                  </a>
                  <button
                    type="button"
                    className="p27-btn p27-btn-xs p27-btn-danger"
                    onClick={() => setPreviewFile(null)}
                  >
                    Close Preview
                  </button>
                </div>
              </div>
              <div className="ds-preview-body">
                {previewFile.previewType === 'image' ? (
                  <img
                    src={getFileViewUrl(previewFile.id)}
                    alt={previewFile.originalName}
                    className="ds-preview-img"
                  />
                ) : previewFile.previewType === 'pdf' ? (
                  <iframe
                    src={getFileViewUrl(previewFile.id)}
                    title={previewFile.originalName}
                    className="ds-preview-pdf"
                  />
                ) : (
                  <div className="p27-muted-note">Preview unavailable; download only.</div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
