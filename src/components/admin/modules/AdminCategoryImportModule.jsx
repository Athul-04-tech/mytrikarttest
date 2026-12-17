import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FolderTree,
  Upload,
  Download,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  XCircle,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Info,
  Clock,
  Filter,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest, fetchProtectedFileWithMeta } from '../../../utils/api';
import { useAuth } from '../../../context/AuthContext';
import {
  CATEGORY_IMPORT_COLUMNS,
  CATEGORY_IMPORT_NOTES,
  CATEGORY_JOB_STATUS_OPTIONS,
  safeCategoryText,
  getCategoryJobStatusMeta,
  getCategoryRowStateMeta,
  getCategoryNodeStatusMeta,
  getCategoryAttrStatusMeta,
  isCategoryImportFinal,
  canCancelCategoryImport,
  canActivateCategoryImport,
  hasCategoryErrorRows,
  hasValidCategoryBranches,
  normalizeCreatedCategoryChoices,
  getUploaderDisplay,
  parseCategoryImportError,
  saveCategoryBlobAsFile,
  hasNextCategoryPage,
  hasPrevCategoryPage,
} from '../../../utils/categoryImportUtils';

const POLL_INTERVAL_MS = 3000;
const DEFAULT_OPEN_DEPTH = 2;

function openNativeDialog(dialogEl) {
  if (!dialogEl) return;
  if (typeof dialogEl.showModal === 'function') {
    if (!dialogEl.open) {
      dialogEl.showModal();
    }
  } else {
    dialogEl.setAttribute('open', '');
  }
}

function closeNativeDialog(dialogEl) {
  if (!dialogEl) return;
  if (typeof dialogEl.close === 'function' && dialogEl.open) {
    dialogEl.close();
  } else {
    dialogEl.removeAttribute('open');
  }
}

function CategoryTreeNode({
  node,
  depth = 0,
  expandControl,
  nodeOverrides,
  onToggleNode,
}) {
  if (!node) return null;
  const nodeKey = safeCategoryText(node.path, safeCategoryText(node.name, `depth-${depth}`));
  const children = Array.isArray(node.children) ? node.children : [];
  const attributes = Array.isArray(node.attributes) ? node.attributes : [];
  const hasChildren = children.length > 0;

  let isExpanded;
  if (Object.prototype.hasOwnProperty.call(nodeOverrides, nodeKey)) {
    isExpanded = nodeOverrides[nodeKey];
  } else if (expandControl.mode === 'all') {
    isExpanded = true;
  } else if (expandControl.mode === 'none') {
    isExpanded = false;
  } else {
    isExpanded = depth < DEFAULT_OPEN_DEPTH;
  }

  const nodeMeta = getCategoryNodeStatusMeta(node.status);

  return (
    <li className="space-y-1.5" data-testid={`tree-node-${nodeKey}`}>
      <div className="p-2.5 rounded-xl bg-white border border-[#EAE3DC] flex flex-col gap-1.5">
        <div className="flex items-center flex-wrap gap-2">
          {hasChildren ? (
            <button
              type="button"
              onClick={() => onToggleNode(nodeKey, !isExpanded)}
              aria-expanded={isExpanded}
              aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${safeCategoryText(node.name)}`}
              className="p-1 rounded-lg hover:bg-[#FFF8F2] text-[#6B6058] cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="w-4 h-4 text-[#FA661C]" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#6B6058]" />
              )}
            </button>
          ) : (
            <span className="w-6 inline-block" aria-hidden="true" />
          )}

          <span className="font-bold text-xs text-[#1A2420]">{safeCategoryText(node.name)}</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${nodeMeta.badgeClass}`}>
            {nodeMeta.label}
          </span>
          {node.path && node.path !== node.name && (
            <span className="text-[11px] font-mono text-[#6B6058]">{node.path}</span>
          )}
        </div>

        {attributes.length > 0 && (
          <div className="pl-7 flex flex-wrap gap-1.5">
            {attributes.map((attr, idx) => {
              const attrMeta = getCategoryAttrStatusMeta(attr.status);
              const details = [];
              if (attr.type) details.push(String(attr.type));
              if (attr.required === true) details.push('required');
              if (attr.is_variation === true) details.push('variation');
              if (Array.isArray(attr.options) && attr.options.length > 0) {
                details.push(`options: ${attr.options.join(' | ')}`);
              }
              return (
                <span
                  key={`${safeCategoryText(attr.name, String(idx))}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#FFF8F2] border border-[#EAE3DC] text-[11px]"
                >
                  <span className="font-semibold text-[#1A2420]">{safeCategoryText(attr.name)}</span>
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold border ${attrMeta.badgeClass}`}>
                    {attrMeta.label}
                  </span>
                  {details.length > 0 && (
                    <span className="text-[#6B6058]">({details.join(', ')})</span>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Lazy-render deeper children only when expanded */}
      {hasChildren && isExpanded && (
        <ul className="pl-5 border-l-2 border-[#EAE3DC] space-y-1.5">
          {children.map((child, idx) => (
            <CategoryTreeNode
              key={safeCategoryText(child.path, `${nodeKey}-${idx}`)}
              node={child}
              depth={depth + 1}
              expandControl={expandControl}
              nodeOverrides={nodeOverrides}
              onToggleNode={onToggleNode}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function AdminCategoryImportModule({ jobId = '' }) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const authRef = useRef({ logout, navigate });
  authRef.current = { logout, navigate };

  const handleUnauthorized = useCallback(async () => {
    if (authRef.current.logout) {
      await authRef.current.logout();
    }
    authRef.current.navigate('/login', { replace: true });
  }, []);

  // Availability & permission state
  const [featureDisabled, setFeatureDisabled] = useState(false);
  const [forbiddenMessage, setForbiddenMessage] = useState('');

  // Step 1: Downloads
  const [downloadingFile, setDownloadingFile] = useState(null); // 'template' | 'export' | 'errors' | null
  const [step1Error, setStep1Error] = useState('');

  // Step 2: Upload & Preview
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadFieldError, setUploadFieldError] = useState('');
  const [uploadBannerError, setUploadBannerError] = useState('');
  const [duplicateFilePrompt, setDuplicateFilePrompt] = useState(false);

  // Active Job & Rows State
  const [activeJob, setActiveJob] = useState(null);
  const [jobLoading, setJobLoading] = useState(false);
  const [jobLoadError, setJobLoadError] = useState('');

  // Tree collapse/expand state
  const [expandControl, setExpandControl] = useState({ mode: 'default', version: 0 });
  const [nodeOverrides, setNodeOverrides] = useState({});

  // Rows pagination & filter
  const [rows, setRows] = useState([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [rowsError, setRowsError] = useState('');
  const [rowStateFilter, setRowStateFilter] = useState('');
  const [rowsPage, setRowsPage] = useState(1);
  const [rowsPageSize, setRowsPageSize] = useState(100);
  const [rowsTotal, setRowsTotal] = useState(0);

  // Step 3: Confirm & Cancel dialogs
  const confirmDialogRef = useRef(null);
  const cancelDialogRef = useRef(null);
  const [confirmMode, setConfirmMode] = useState(null); // 'all' | 'valid_only' | null
  const [confirmInFlight, setConfirmInFlight] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelInFlight, setCancelInFlight] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [errorsDownloadError, setErrorsDownloadError] = useState('');

  // Activation state (shown on completed / completed_with_errors)
  const activateDialogRef = useRef(null);
  const [createdCategorySearch, setCreatedCategorySearch] = useState('');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
  const [activateMode, setActivateMode] = useState(null); // 'all' | 'selected' | null
  const [activateInFlight, setActivateInFlight] = useState(false);
  const [activateError, setActivateError] = useState('');
  const [activateResult, setActivateResult] = useState(null);

  const createdCategoryChoices = useMemo(
    () => normalizeCreatedCategoryChoices(activeJob?.created_categories),
    [activeJob?.created_categories]
  );

  const filteredCreatedCategoryChoices = useMemo(() => {
    const query = createdCategorySearch.trim().toLowerCase();
    if (!query) return createdCategoryChoices;
    return createdCategoryChoices.filter(
      (item) =>
        item.path.toLowerCase().includes(query) ||
        String(item.id).toLowerCase().includes(query)
    );
  }, [createdCategoryChoices, createdCategorySearch]);

  useEffect(() => {
    setSelectedCategoryIds(
      createdCategoryChoices.filter((item) => !item.isActive).map((item) => item.id)
    );
  }, [activeJob?.id, createdCategoryChoices]);

  // History list state
  const [historyJobs, setHistoryJobs] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('');
  const [historyUploaderFilter, setHistoryUploaderFilter] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(20);
  const [historyTotal, setHistoryTotal] = useState(0);

  const resetTreeExpansion = useCallback(() => {
    setExpandControl((prev) => ({ mode: 'default', version: prev.version + 1 }));
    setNodeOverrides({});
  }, []);

  const handleToggleTreeNode = useCallback((nodeKey, nextExpanded) => {
    setNodeOverrides((prev) => ({ ...prev, [nodeKey]: nextExpanded }));
  }, []);

  // Load paginated history jobs
  const fetchHistory = useCallback(
    async ({
      nextPage = 1,
      statusVal = historyStatusFilter,
      uploaderVal = historyUploaderFilter,
      silentErrors = false,
    } = {}) => {
      setHistoryLoading(true);
      if (!silentErrors) setHistoryError('');
      try {
        const params = new URLSearchParams();
        params.set('page', String(nextPage));
        params.set('page_size', '20');
        if (statusVal) params.set('status', statusVal);
        if (uploaderVal.trim()) params.set('uploader', uploaderVal.trim());

        const data = await apiRequest(`/api/products/admin/category-imports/?${params.toString()}`);
        setFeatureDisabled(false);
        setForbiddenMessage('');
        setHistoryJobs(Array.isArray(data?.jobs) ? data.jobs : []);
        setHistoryPage(Number(data?.page) || nextPage);
        setHistoryPageSize(Number(data?.page_size) || 20);
        setHistoryTotal(Number(data?.total) || 0);
        return { ok: true };
      } catch (err) {
        if (err?.status === 401) {
          await handleUnauthorized();
          return { ok: false, status: 401 };
        }
        if (err?.status === 404) {
          setFeatureDisabled(true);
          return { ok: false, status: 404 };
        }
        if (err?.status === 403) {
          const parsed = parseCategoryImportError(err, 'You do not have permission to access category imports.');
          setForbiddenMessage(parsed.general);
          return { ok: false, status: 403 };
        }
        if (!silentErrors) {
          const parsed = parseCategoryImportError(err, 'Unable to load category import history.');
          setHistoryError(parsed.general);
        }
        return { ok: false, status: err?.status || 0 };
      } finally {
        setHistoryLoading(false);
      }
    },
    [historyStatusFilter, historyUploaderFilter, handleUnauthorized]
  );

  // Fetch rows table for a job
  const fetchJobRows = useCallback(
    async (targetJobId, stateFilter = '', pageNum = 1) => {
      if (!targetJobId) return;
      setRowsLoading(true);
      setRowsError('');
      try {
        const params = new URLSearchParams();
        params.set('page', String(pageNum));
        params.set('page_size', '100');
        if (stateFilter) params.set('state', stateFilter);
        const data = await apiRequest(
          `/api/products/admin/category-imports/${encodeURIComponent(targetJobId)}/rows/?${params.toString()}`
        );
        setRows(Array.isArray(data?.rows) ? data.rows : []);
        setRowsPage(Number(data?.page) || pageNum);
        setRowsPageSize(Number(data?.page_size) || 100);
        setRowsTotal(Number(data?.total) || 0);
      } catch (err) {
        if (err?.status === 401) {
          await handleUnauthorized();
          return;
        }
        const parsed = parseCategoryImportError(err, 'Unable to load import rows.');
        setRowsError(parsed.general);
      } finally {
        setRowsLoading(false);
      }
    },
    [handleUnauthorized]
  );

  // Load job detail
  const loadJobById = useCallback(
    async (targetJobId, { syncUrl = false } = {}) => {
      if (!targetJobId) return;
      setJobLoading(true);
      setJobLoadError('');
      setConfirmError('');
      setCancelError('');
      setErrorsDownloadError('');
      setActivateError('');
      setActivateResult(null);
      setCreatedCategorySearch('');
      setSelectedCategoryIds([]);
      try {
        const data = await apiRequest(`/api/products/admin/category-imports/${encodeURIComponent(targetJobId)}/`);
        setFeatureDisabled(false);
        setForbiddenMessage('');
        setActiveJob(data);
        resetTreeExpansion();
        setRowStateFilter('');
        setRowsPage(1);
        if (syncUrl) {
          navigate(`/admin/category-import/${data.id}`, { replace: true });
        }
        await fetchJobRows(data.id, '', 1);
      } catch (err) {
        if (err?.status === 401) {
          await handleUnauthorized();
          return;
        }
        if (err?.status === 403) {
          const parsed = parseCategoryImportError(err, 'You do not have permission to view this import.');
          setForbiddenMessage(parsed.general);
          return;
        }
        if (err?.status === 404) {
          setJobLoadError('Category import job not found.');
          setActiveJob(null);
          setRows([]);
          return;
        }
        const parsed = parseCategoryImportError(err, 'Unable to load category import job.');
        setJobLoadError(parsed.general);
      } finally {
        setJobLoading(false);
      }
    },
    [fetchJobRows, handleUnauthorized, navigate, resetTreeExpansion]
  );

  // Initial mount & jobId route param sync
  useEffect(() => {
    let active = true;
    async function init() {
      const historyResult = await fetchHistory({ nextPage: 1 });
      if (!active) return;
      if (!historyResult.ok && (historyResult.status === 404 || historyResult.status === 403 || historyResult.status === 401)) {
        return;
      }
      if (jobId) {
        await loadJobById(jobId);
      } else {
        setActiveJob(null);
        setRows([]);
        setActivateResult(null);
      }
    }
    init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  // Poll job while importing; stop on final status or unmount
  const pollingJobId = activeJob?.status === 'importing' ? activeJob.id : null;
  useEffect(() => {
    if (!pollingJobId) return undefined;

    let cancelled = false;
    let timerId = null;

    const scheduleNext = () => {
      if (cancelled) return;
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        try {
          const updated = await apiRequest(`/api/products/admin/category-imports/${pollingJobId}/`);
          if (cancelled) return;
          setActiveJob(updated);
          if (isCategoryImportFinal(updated?.status)) {
            await fetchJobRows(pollingJobId, '', 1);
            await fetchHistory({ nextPage: 1, silentErrors: true });
            return;
          }
          if (updated?.status === 'importing') {
            scheduleNext();
          }
        } catch (err) {
          if (cancelled) return;
          if (err?.status === 401) {
            await handleUnauthorized();
            return;
          }
          scheduleNext();
        }
      }, POLL_INTERVAL_MS);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [pollingJobId, fetchJobRows, fetchHistory, handleUnauthorized]);

  // Native <dialog> syncs
  useEffect(() => {
    const dialogEl = confirmDialogRef.current;
    if (!dialogEl) return;
    if (confirmMode) openNativeDialog(dialogEl);
    else closeNativeDialog(dialogEl);
  }, [confirmMode]);

  useEffect(() => {
    const dialogEl = cancelDialogRef.current;
    if (!dialogEl) return;
    if (cancelDialogOpen) openNativeDialog(dialogEl);
    else closeNativeDialog(dialogEl);
  }, [cancelDialogOpen]);

  useEffect(() => {
    const dialogEl = activateDialogRef.current;
    if (!dialogEl) return;
    if (activateMode) openNativeDialog(dialogEl);
    else closeNativeDialog(dialogEl);
  }, [activateMode]);

  // Authenticated downloads
  const handleProtectedDownload = async (kind, endpoint, fallbackName) => {
    if (downloadingFile) return;
    setDownloadingFile(kind);
    if (kind === 'errors') {
      setErrorsDownloadError('');
    } else {
      setStep1Error('');
    }
    try {
      const { blob, filename } = await fetchProtectedFileWithMeta(endpoint);
      saveCategoryBlobAsFile(blob, filename, fallbackName);
    } catch (err) {
      if (err?.status === 401) {
        await handleUnauthorized();
        return;
      }
      const parsed = parseCategoryImportError(err, 'Unable to download file.');
      if (kind === 'errors') {
        setErrorsDownloadError(parsed.general);
      } else {
        setStep1Error(parsed.general);
      }
    } finally {
      setDownloadingFile(null);
    }
  };

  // Step 2: Upload & Preview (also used for allow_reupload=true retry)
  const submitUpload = async ({ allowReupload = false } = {}) => {
    if (uploading) return;
    setUploadFieldError('');
    setUploadBannerError('');
    if (!allowReupload) {
      setDuplicateFilePrompt(false);
    }

    if (!selectedFile) {
      setUploadFieldError('Please select a CSV file.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (allowReupload) {
        formData.append('allow_reupload', 'true');
      }
      const data = await apiRequest('/api/products/admin/category-imports/', {
        method: 'POST',
        body: formData,
      });

      setDuplicateFilePrompt(false);
      setActiveJob(data);
      setActivateResult(null);
      setActivateError('');
      setConfirmError('');
      setCancelError('');
      setErrorsDownloadError('');
      resetTreeExpansion();
      setRowStateFilter('');
      setRowsPage(1);
      setRowsPageSize(100);
      setRows(Array.isArray(data?.rows) ? data.rows : []);
      setRowsTotal(Number(data?.total_rows) || (Array.isArray(data?.rows) ? data.rows.length : 0));
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (data?.id !== undefined && data?.id !== null) {
        navigate(`/admin/category-import/${data.id}`, { replace: true });
      }
      await fetchHistory({ nextPage: 1, silentErrors: true });
    } catch (err) {
      if (err?.status === 401) {
        await handleUnauthorized();
        return;
      }
      if (err?.status === 404) {
        setFeatureDisabled(true);
        return;
      }
      if (err?.status === 403) {
        const parsed = parseCategoryImportError(err, 'You do not have permission to upload category imports.');
        setUploadBannerError(parsed.general);
        return;
      }
      const parsed = parseCategoryImportError(err, 'Upload failed.');
      if (parsed.fieldErrors.file) {
        setUploadFieldError(parsed.fieldErrors.file);
      }
      if (parsed.general) {
        setUploadBannerError(parsed.general);
      } else if (!parsed.fieldErrors.file) {
        const firstField = Object.values(parsed.fieldErrors)[0];
        if (firstField) setUploadBannerError(firstField);
      }
      if (err?.status === 409 && parsed.code === 'duplicate_file') {
        setDuplicateFilePrompt(true);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    await submitUpload({ allowReupload: false });
  };

  // Step 3: Confirm import
  const handleConfirmImport = async () => {
    if (!activeJob || confirmInFlight) return;
    setConfirmInFlight(true);
    setConfirmError('');
    try {
      const payload = {
        file_hash: activeJob.file_hash,
      };
      if (confirmMode === 'valid_only') {
        payload.import_valid_only = true;
      }
      const res = await apiRequest(`/api/products/admin/category-imports/${activeJob.id}/confirm/`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const nextJob = res?.job ? res.job : { ...activeJob, status: 'importing' };
      setActiveJob(nextJob);
      setConfirmMode(null);
      await fetchHistory({ nextPage: historyPage, silentErrors: true });
    } catch (err) {
      if (err?.status === 401) {
        setConfirmMode(null);
        await handleUnauthorized();
        return;
      }
      const parsed = parseCategoryImportError(err, 'Unable to start category import.');
      setConfirmError(parsed.general || Object.values(parsed.fieldErrors)[0] || 'Unable to start category import.');
    } finally {
      setConfirmInFlight(false);
    }
  };

  // Step 3: Cancel preview
  const handleCancelUpload = async () => {
    if (!activeJob || cancelInFlight) return;
    setCancelInFlight(true);
    setCancelError('');
    try {
      const res = await apiRequest(`/api/products/admin/category-imports/${activeJob.id}/cancel/`, {
        method: 'POST',
      });
      setActiveJob(res);
      setCancelDialogOpen(false);
      await fetchHistory({ nextPage: historyPage, silentErrors: true });
    } catch (err) {
      if (err?.status === 401) {
        setCancelDialogOpen(false);
        await handleUnauthorized();
        return;
      }
      const parsed = parseCategoryImportError(err, 'Unable to cancel import.');
      setCancelError(parsed.general);
    } finally {
      setCancelInFlight(false);
    }
  };

  // Step 4: Activate imported categories
  const handleActivateConfirm = async () => {
    if (!activeJob || activateInFlight) return;
    setActivateInFlight(true);
    setActivateError('');
    try {
      const bodyPayload =
        activateMode === 'selected' ? { category_ids: selectedCategoryIds } : {};
      const res = await apiRequest(`/api/products/admin/category-imports/${activeJob.id}/activate/`, {
        method: 'POST',
        body: JSON.stringify(bodyPayload),
      });
      setActivateResult(res);
      if (Array.isArray(res?.activated_ids) && res.activated_ids.length > 0) {
        const activatedSet = new Set(res.activated_ids.map(String));
        setActiveJob((prev) => {
          if (!prev || !Array.isArray(prev.created_categories)) return prev;
          return {
            ...prev,
            created_categories: prev.created_categories.map((item) =>
              item && activatedSet.has(String(item.id)) ? { ...item, is_active: true } : item
            ),
          };
        });
      }
      setActivateMode(null);
    } catch (err) {
      if (err?.status === 401) {
        setActivateMode(null);
        await handleUnauthorized();
        return;
      }
      const parsed = parseCategoryImportError(err, 'Unable to activate categories.');
      setActivateError(parsed.general || Object.values(parsed.fieldErrors)[0] || 'Unable to activate categories.');
    } finally {
      setActivateInFlight(false);
    }
  };

  const handleToggleCategoryChoice = (catId) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  // Rows filter & pagination handlers
  const handleRowFilterChange = async (newState) => {
    if (!activeJob || rowsLoading) return;
    setRowStateFilter(newState);
    setRowsPage(1);
    await fetchJobRows(activeJob.id, newState, 1);
  };

  const handleRowPageChange = async (nextPage) => {
    if (!activeJob || rowsLoading) return;
    await fetchJobRows(activeJob.id, rowStateFilter, nextPage);
  };

  const handleHistoryFilterSubmit = async (e) => {
    e.preventDefault();
    if (historyLoading) return;
    await fetchHistory({ nextPage: 1 });
  };

  const handleHistoryReset = async () => {
    if (historyLoading) return;
    setHistoryStatusFilter('');
    setHistoryUploaderFilter('');
    await fetchHistory({ nextPage: 1, statusVal: '', uploaderVal: '' });
  };

  // Feature off (404): hide area quietly
  if (featureDisabled) {
    return (
      <section className="bg-white p-8 rounded-3xl border border-[#EAE3DC] text-center space-y-2" data-testid="category-import-unavailable">
        <p className="text-sm font-bold text-[#1A2420]">This feature is not turned on yet.</p>
      </section>
    );
  }

  // Forbidden (403)
  if (forbiddenMessage) {
    return (
      <section className="bg-white p-6 rounded-3xl border border-[#EAE3DC]">
        <div role="alert" className="p-4 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-2xl text-xs text-[#D7263D] font-semibold flex items-start space-x-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{forbiddenMessage}</span>
        </div>
      </section>
    );
  }

  const jobStatusMeta = activeJob ? getCategoryJobStatusMeta(activeJob.status) : null;
  const isPostImportState =
    activeJob && ['importing', 'completed', 'completed_with_errors', 'failed'].includes(activeJob.status);
  const rowFilterOptions = isPostImportState
    ? [
        { value: '', label: 'All' },
        { value: 'created', label: 'Created' },
        { value: 'skipped', label: 'Skipped' },
        { value: 'failed', label: 'Failed' },
        { value: 'invalid', label: 'Invalid' },
      ]
    : [
        { value: '', label: 'All' },
        { value: 'valid', label: 'Valid' },
        { value: 'invalid', label: 'Invalid' },
      ];

  const canStartFullImport = activeJob?.status === 'validated' && Boolean(activeJob.file_hash) && Number(activeJob.total_rows) > 0;
  const canImportValidBranches = activeJob?.status === 'validation_failed' && hasValidCategoryBranches(activeJob);
  const isNothingValid = activeJob?.status === 'validation_failed' && !canImportValidBranches;
  const showErrorDownload = activeJob && hasCategoryErrorRows(activeJob);
  const showCancelButton = activeJob && canCancelCategoryImport(activeJob.status);
  const showActivationPanel = activeJob && canActivateCategoryImport(activeJob.status);
  const treeNodes = Array.isArray(activeJob?.tree) ? activeJob.tree : [];
  const jobValidationErrors = Array.isArray(activeJob?.validation_errors) ? activeJob.validation_errors : [];

  return (
    <section className="space-y-6 text-sm animate-reveal" data-testid="admin-category-import-module">
      {/* Header */}
      <div className="bg-white p-5 rounded-3xl border border-[#EAE3DC] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#FA661C] font-['Outfit']">
            Category import
          </h1>
          <p className="text-xs text-[#6B6058] mt-0.5">
            Upload a CSV of categories and attributes, review the planned tree, run the import, and activate new categories after review.
          </p>
        </div>
        {activeJob && (
          <button
            type="button"
            onClick={() => navigate('/admin/category-import')}
            className="px-3.5 py-2 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF8F2] text-xs font-bold text-[#6B6058] inline-flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back to all category imports</span>
          </button>
        )}
      </div>

      {/* Step 1: Get the file */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-4">
        <div className="flex items-center space-x-2.5">
          <span className="w-6 h-6 rounded-full bg-[#FFF3EC] text-[#FA661C] text-xs font-black flex items-center justify-center border border-[#FA661C]/30">
            1
          </span>
          <h2 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
            Get the file
          </h2>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={downloadingFile !== null}
            onClick={() =>
              handleProtectedDownload(
                'template',
                '/api/products/admin/category-imports/template/',
                'category-import-template.csv'
              )
            }
            className="px-4 py-2.5 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold inline-flex items-center space-x-2 cursor-pointer"
          >
            {downloadingFile === 'template' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Downloading template...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Download template</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={downloadingFile !== null}
            onClick={() =>
              handleProtectedDownload(
                'export',
                '/api/products/admin/category-imports/export/',
                'category-tree-export.csv'
              )
            }
            className="px-4 py-2.5 bg-[#FFF3EC] hover:bg-[#FF811A]/20 disabled:opacity-50 text-[#FA661C] border border-[#FA661C]/30 rounded-xl text-xs font-extrabold inline-flex items-center space-x-2 cursor-pointer"
          >
            {downloadingFile === 'export' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Downloading tree...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Download current category tree</span>
              </>
            )}
          </button>
        </div>

        {step1Error && (
          <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-medium flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{step1Error}</span>
          </div>
        )}

        {/* How to fill it */}
        <div className="p-4 rounded-2xl bg-[#FFF8F2] border border-[#EAE3DC] space-y-3">
          <div className="flex items-center space-x-2 text-[#1A2420]">
            <Info className="w-4 h-4 text-[#FA661C]" />
            <h3 className="text-xs font-black uppercase tracking-wider text-[#FA661C]">
              How to fill it
            </h3>
          </div>

          <ul className="list-disc pl-5 space-y-1 text-xs text-[#1A2420]">
            {CATEGORY_IMPORT_NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>

          <div className="pt-2 border-t border-[#EAE3DC]">
            <p className="text-xs font-bold text-[#1A2420] mb-1.5">Columns in order:</p>
            <div className="flex flex-wrap gap-1.5" data-testid="category-column-chips">
              {CATEGORY_IMPORT_COLUMNS.map((col) => (
                <span
                  key={col}
                  className="px-2 py-0.5 rounded-lg bg-white border border-[#EAE3DC] font-mono text-[11px] text-[#1A2420]"
                >
                  {col}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Step 2: Upload and check */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-4">
        <div className="flex items-center space-x-2.5">
          <span className="w-6 h-6 rounded-full bg-[#FFF3EC] text-[#FA661C] text-xs font-black flex items-center justify-center border border-[#FA661C]/30">
            2
          </span>
          <h2 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
            Upload and check
          </h2>
        </div>

        <form onSubmit={handleUploadSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label htmlFor="category-csv-file" className="block text-xs font-bold text-[#6B6058] mb-1.5">
                Category CSV file (.csv)
              </label>
              <input
                ref={fileInputRef}
                id="category-csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSelectedFile(file);
                  setUploadFieldError('');
                  setUploadBannerError('');
                  setDuplicateFilePrompt(false);
                }}
                disabled={uploading}
                className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2 text-xs bg-[#FFF8F2]/30 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:bg-[#FFF3EC] file:text-[#FA661C] file:font-bold"
              />
              {uploadFieldError && (
                <p role="alert" className="text-xs text-[#D7263D] font-semibold mt-1">
                  {uploadFieldError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="px-5 py-2.5 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-extrabold flex items-center justify-center space-x-2 transition-all cursor-pointer shrink-0"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Checking file...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Upload and check</span>
                </>
              )}
            </button>
          </div>

          {uploadBannerError && (
            <div role="alert" className="p-3.5 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-2xl text-xs text-[#D7263D] font-semibold flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{uploadBannerError}</span>
              </div>
              {duplicateFilePrompt && selectedFile && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => submitUpload({ allowReupload: true })}
                  className="px-3.5 py-1.5 bg-white hover:bg-[#FFF8F2] disabled:opacity-50 text-[#D7263D] border border-[#D7263D]/40 rounded-xl text-xs font-extrabold cursor-pointer shrink-0"
                >
                  Upload anyway
                </button>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Job load error / loading */}
      {jobLoadError && (
        <div role="alert" className="p-4 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-2xl text-xs text-[#D7263D] font-semibold flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{jobLoadError}</span>
        </div>
      )}

      {jobLoading && (
        <div className="bg-white p-8 rounded-3xl border border-[#EAE3DC] text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-[#FA661C] mx-auto" />
          <p className="text-xs font-bold text-[#6B6058]">Loading category import job...</p>
        </div>
      )}

      {/* Steps 3 & 4: Job Preview, Tree, Rows, Confirm, Progress & Activate */}
      {activeJob && !jobLoading && (
        <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-5" data-testid="category-import-job-panel">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EAE3DC]">
            <div className="space-y-1">
              <div className="flex items-center flex-wrap gap-2">
                <FolderTree className="w-5 h-5 text-[#FA661C]" />
                <h2 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
                  Category Import Job #{safeCategoryText(activeJob.id)}
                </h2>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${jobStatusMeta.badgeClass}`}>
                  {jobStatusMeta.label}
                </span>
              </div>
              <p className="text-xs text-[#6B6058]">
                File: <span className="font-semibold text-[#1A2420]">{safeCategoryText(activeJob.original_filename)}</span>
                {activeJob.created_at ? ` · Created: ${safeCategoryText(activeJob.created_at)}` : ''}
                {getUploaderDisplay(activeJob) !== '—' ? ` · Uploader: ${getUploaderDisplay(activeJob)}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => loadJobById(activeJob.id)}
              disabled={jobLoading}
              className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF8F2] text-xs font-bold text-[#6B6058] inline-flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {/* Server Counts (displayed verbatim, zero browser maths) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="p-3 rounded-2xl bg-[#FFF8F2] border border-[#EAE3DC]">
              <p className="text-[11px] font-bold text-[#6B6058] uppercase">Total rows</p>
              <p className="text-lg font-black text-[#1A2420]" data-testid="cat-job-total-rows">
                {safeCategoryText(activeJob.total_rows, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <p className="text-[11px] font-bold text-emerald-800 uppercase">Valid rows</p>
              <p className="text-lg font-black text-emerald-700" data-testid="cat-job-valid-rows">
                {safeCategoryText(activeJob.valid_rows, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-sky-50/70 border border-sky-200">
              <p className="text-[11px] font-bold text-sky-800 uppercase">Categories to create</p>
              <p className="text-lg font-black text-sky-700">
                {safeCategoryText(activeJob.categories_to_create, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-sky-50/50 border border-sky-200">
              <p className="text-[11px] font-bold text-sky-800 uppercase">Attributes to create</p>
              <p className="text-lg font-black text-sky-700">
                {safeCategoryText(activeJob.attributes_to_create, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200">
              <p className="text-[11px] font-bold text-rose-800 uppercase">Failed</p>
              <p className="text-lg font-black text-rose-700" data-testid="cat-job-failed-count">
                {safeCategoryText(activeJob.failed_count, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50/40 border border-[#EAE3DC]">
              <p className="text-[11px] font-bold text-[#6B6058] uppercase">Categories created</p>
              <p className="text-lg font-black text-[#1A2420]" data-testid="cat-job-categories-created">
                {safeCategoryText(activeJob.categories_created, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50/40 border border-[#EAE3DC]">
              <p className="text-[11px] font-bold text-[#6B6058] uppercase">Attributes created</p>
              <p className="text-lg font-black text-[#1A2420]">
                {safeCategoryText(activeJob.attributes_created, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50/40 border border-[#EAE3DC]">
              <p className="text-[11px] font-bold text-[#6B6058] uppercase">Options created</p>
              <p className="text-lg font-black text-[#1A2420]">
                {safeCategoryText(activeJob.options_created, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50/50 border border-[#EAE3DC]">
              <p className="text-[11px] font-bold text-[#6B6058] uppercase">Skipped</p>
              <p className="text-lg font-black text-[#1A2420]">
                {safeCategoryText(activeJob.skipped_count, '0')}
              </p>
            </div>
            {activeJob.preview_summary && activeJob.preview_summary.invalid_rows !== undefined && (
              <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200">
                <p className="text-[11px] font-bold text-amber-800 uppercase">Invalid rows (preview)</p>
                <p className="text-lg font-black text-amber-800">
                  {safeCategoryText(activeJob.preview_summary.invalid_rows, '0')}
                </p>
              </div>
            )}
          </div>

          {/* Neutral Queued / Running Banner */}
          {activeJob.status === 'importing' && (
            <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex items-start space-x-3" data-testid="cat-importing-banner">
              <Clock className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Import in progress</p>
                <p>
                  Your import is queued or running. This can take a few minutes. You can leave this page and come back.
                </p>
              </div>
            </div>
          )}

          {/* Final Banners & Failure Summary */}
          {activeJob.status === 'completed' && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start space-x-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Import completed</p>
                <p>New categories, attributes, and options were created as INACTIVE. Review and activate them below.</p>
              </div>
            </div>
          )}

          {activeJob.status === 'completed_with_errors' && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start space-x-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Import completed with errors</p>
                <p>Valid branches were imported as INACTIVE. Download the error file to inspect rows that failed or were invalid.</p>
              </div>
            </div>
          )}

          {activeJob.failure_summary && (
            <div role="alert" className="p-4 rounded-2xl bg-[#FDE8EA] border border-[#D7263D]/40 text-xs text-[#D7263D] font-semibold flex items-start space-x-2.5">
              <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{activeJob.failure_summary}</span>
            </div>
          )}

          {/* Top-level or Parse Validation Errors (when file metadata/parse failed without rows) */}
          {jobValidationErrors.length > 0 && rows.length === 0 && (
            <div role="alert" className="p-4 rounded-2xl bg-[#FDE8EA] border border-[#D7263D]/40 text-xs text-[#D7263D] space-y-1">
              <p className="font-bold">Validation issues</p>
              <ul className="list-disc pl-5 space-y-0.5">
                {jobValidationErrors.map((issue, idx) => (
                  <li key={`${safeCategoryText(issue.code)}-${safeCategoryText(issue.row_number)}-${idx}`}>
                    {issue.row_number ? `Row ${issue.row_number}: ` : ''}
                    {issue.column ? `[${issue.column}] ` : ''}
                    {safeCategoryText(issue.message)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Step 3 Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            {canStartFullImport && (
              <button
                type="button"
                disabled={confirmInFlight || cancelInFlight}
                onClick={() => {
                  setConfirmError('');
                  setConfirmMode('all');
                }}
                className="px-4 py-2.5 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Start import
              </button>
            )}

            {canImportValidBranches && (
              <button
                type="button"
                disabled={confirmInFlight || cancelInFlight}
                onClick={() => {
                  setConfirmError('');
                  setConfirmMode('valid_only');
                }}
                className="px-4 py-2.5 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Import valid branches only
              </button>
            )}

            {showErrorDownload && (
              <button
                type="button"
                disabled={downloadingFile !== null}
                onClick={() =>
                  handleProtectedDownload(
                    'errors',
                    `/api/products/admin/category-imports/${activeJob.id}/errors.csv`,
                    `category-import-${activeJob.id}-errors.csv`
                  )
                }
                className="px-4 py-2.5 bg-white hover:bg-[#FFF8F2] disabled:opacity-50 text-[#1A2420] border border-[#EAE3DC] rounded-xl text-xs font-extrabold inline-flex items-center space-x-1.5 cursor-pointer"
              >
                {downloadingFile === 'errors' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Downloading error file...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" />
                    <span>Download error file</span>
                  </>
                )}
              </button>
            )}

            {isNothingValid && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.focus()}
                className="px-4 py-2.5 bg-[#FFF3EC] hover:bg-[#FF811A]/20 text-[#FA661C] border border-[#FA661C]/30 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Upload a corrected file
              </button>
            )}

            {showCancelButton && (
              <button
                type="button"
                disabled={cancelInFlight || confirmInFlight}
                onClick={() => {
                  setCancelError('');
                  setCancelDialogOpen(true);
                }}
                className="px-4 py-2.5 bg-[#FDE8EA] hover:bg-[#D7263D]/20 disabled:opacity-50 text-[#D7263D] border border-[#D7263D]/40 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Cancel this upload
              </button>
            )}
          </div>

          {errorsDownloadError && (
            <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-medium">
              {errorsDownloadError}
            </div>
          )}

          {/* Step 4b: Activate Imported Categories Panel */}
          {showActivationPanel && (
            <div className="p-5 rounded-2xl bg-[#FFF8F2] border border-[#FF811A]/40 space-y-4" data-testid="category-activate-panel">
              <div className="flex items-start space-x-3">
                <ShieldCheck className="w-5 h-5 text-[#FA661C] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-['Outfit'] font-extrabold text-sm text-[#1A2420]">
                    Activate imported categories
                  </h3>
                  <p className="text-xs text-[#6B6058]">
                    These categories are inactive and hidden from the public site.
                  </p>
                </div>
              </div>

              {createdCategoryChoices.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#1A2420]">
                      Select categories created by this import ({createdCategoryChoices.length}) or activate all at once:
                    </p>
                    <input
                      type="search"
                      aria-label="Search created categories"
                      value={createdCategorySearch}
                      onChange={(e) => setCreatedCategorySearch(e.target.value)}
                      placeholder="Search created categories..."
                      className="sm:w-64 bg-white border border-[#EAE3DC] rounded-xl px-3 py-1.5 text-xs text-[#1A2420] focus:outline-none focus:ring-2 focus:ring-[#FA661C]"
                    />
                  </div>
                  <div className="max-h-72 overflow-y-auto bg-white rounded-xl border border-[#EAE3DC] p-3 space-y-2">
                    {filteredCreatedCategoryChoices.length === 0 ? (
                      <p className="text-xs text-[#6B6058]">No created categories match your search.</p>
                    ) : (
                      filteredCreatedCategoryChoices.map((cat) => (
                        <label
                          key={cat.id}
                          className="flex items-center justify-between gap-2 text-xs text-[#1A2420] cursor-pointer py-0.5"
                        >
                          <span className="flex items-center space-x-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={selectedCategoryIds.includes(cat.id)}
                              onChange={() => handleToggleCategoryChoice(cat.id)}
                              className="rounded border-[#EAE3DC] text-[#FA661C] shrink-0"
                            />
                            <span className="font-mono text-[#6B6058] shrink-0">#{cat.id}</span>
                            <span className="font-semibold break-words">{cat.path}</span>
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                              cat.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {cat.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={activateInFlight || selectedCategoryIds.length === 0}
                      onClick={() => {
                        setActivateError('');
                        setActivateMode('selected');
                      }}
                      className="px-4 py-2 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold cursor-pointer"
                    >
                      Activate selected categories
                    </button>
                    <button
                      type="button"
                      disabled={activateInFlight}
                      onClick={() => {
                        setActivateError('');
                        setActivateMode('all');
                      }}
                      className="px-4 py-2 bg-white hover:bg-[#FFF3EC] disabled:opacity-50 text-[#FA661C] border border-[#FA661C]/40 rounded-xl text-xs font-extrabold cursor-pointer"
                    >
                      Activate all categories created by this import
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    disabled={activateInFlight}
                    onClick={() => {
                      setActivateError('');
                      setActivateMode('all');
                    }}
                    className="px-4 py-2.5 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    Activate all categories created by this import
                  </button>
                </div>
              )}

              {activateResult && (
                <div className="space-y-3" data-testid="activation-result">
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    {Array.isArray(activateResult.activated_ids) && activateResult.activated_ids.length > 0 ? (
                      <p className="font-bold">
                        Activated category IDs: {activateResult.activated_ids.join(', ')}
                      </p>
                    ) : (
                      <p className="font-bold">
                        All matching categories from this import are already active.
                      </p>
                    )}
                  </div>

                  {Array.isArray(activateResult.warnings) && activateResult.warnings.length > 0 && (
                    <div
                      role="region"
                      aria-label="Activation warnings"
                      data-testid="activation-warnings-panel"
                      className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2"
                    >
                      <div className="flex items-center space-x-2 font-extrabold text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Commission rule warnings</span>
                      </div>
                      <ul className="list-disc pl-5 space-y-1">
                        {activateResult.warnings.map((w, idx) => (
                          <li key={`${safeCategoryText(w.category_id, String(idx))}-${idx}`}>
                            {w.category_id !== undefined && w.category_id !== null
                              ? `Category #${w.category_id}: `
                              : ''}
                            {safeCategoryText(w.message)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tree Preview */}
          <div className="space-y-3 pt-2 border-t border-[#EAE3DC]" data-testid="category-tree-preview">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-['Outfit'] font-extrabold text-sm text-[#1A2420]">
                  Tree preview
                </h3>
                <p className="text-[11px] text-[#6B6058]">
                  Top levels expand first; deeper branches expand on demand.
                </p>
              </div>
              {treeNodes.length > 0 && (
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNodeOverrides({});
                      setExpandControl((prev) => ({ mode: 'all', version: prev.version + 1 }));
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] bg-white hover:bg-[#FFF8F2] text-xs font-bold text-[#1A2420] cursor-pointer"
                  >
                    Expand all
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNodeOverrides({});
                      setExpandControl((prev) => ({ mode: 'none', version: prev.version + 1 }));
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] bg-white hover:bg-[#FFF8F2] text-xs font-bold text-[#1A2420] cursor-pointer"
                  >
                    Collapse all
                  </button>
                </div>
              )}
            </div>

            {treeNodes.length === 0 ? (
              <p className="text-xs text-[#6B6058] bg-[#FFF8F2]/50 p-4 rounded-2xl border border-[#EAE3DC]">
                No category tree nodes were generated for this file.
              </p>
            ) : (
              <div className="p-3 rounded-2xl bg-[#FFF8F2]/50 border border-[#EAE3DC]">
                <ul className="space-y-2">
                  {treeNodes.map((node, idx) => (
                    <CategoryTreeNode
                      key={safeCategoryText(node.path, `root-${idx}`)}
                      node={node}
                      depth={0}
                      expandControl={expandControl}
                      nodeOverrides={nodeOverrides}
                      onToggleNode={handleToggleTreeNode}
                    />
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Rows Table (server filter & server pagination) */}
          <div className="space-y-3 pt-2 border-t border-[#EAE3DC]" data-testid="category-rows-section">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter category rows by state">
                {rowFilterOptions.map((opt) => (
                  <button
                    key={opt.value || 'all'}
                    type="button"
                    onClick={() => handleRowFilterChange(opt.value)}
                    disabled={rowsLoading}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      rowStateFilter === opt.value
                        ? 'bg-[#FA661C] text-white border-[#FA661C]'
                        : 'bg-white text-[#6B6058] border-[#EAE3DC] hover:bg-[#FFF8F2]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-[#6B6058] font-medium">
                Page {safeCategoryText(rowsPage, '1')} · Matching rows: {safeCategoryText(rowsTotal, '0')}
              </span>
            </div>

            {rowsError && (
              <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-medium">
                {rowsError}
              </div>
            )}

            {rowsLoading ? (
              <div className="p-8 text-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#FA661C] mx-auto" />
              </div>
            ) : rows.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B6058] bg-[#FFF8F2]/50 rounded-2xl border border-[#EAE3DC]">
                No rows match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#EAE3DC] rounded-2xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#FFF8F2] text-[#FA661C] border-b border-[#EAE3DC]">
                      <th className="p-3 font-bold">Row</th>
                      <th className="p-3 font-bold">Category path</th>
                      <th className="p-3 font-bold">Attribute</th>
                      <th className="p-3 font-bold">State</th>
                      <th className="p-3 font-bold">Column</th>
                      <th className="p-3 font-bold">Error / Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE3DC]">
                    {rows.map((row) => {
                      const stateMeta = getCategoryRowStateMeta(row.state);
                      return (
                        <tr key={row.row_number} className="hover:bg-[#FFF8F2]/30 align-top">
                          <td className="p-3 font-mono font-bold text-[#1A2420]">
                            {safeCategoryText(row.row_number)}
                          </td>
                          <td className="p-3 text-[#1A2420]">{safeCategoryText(row.category_path)}</td>
                          <td className="p-3 text-[#1A2420]">{safeCategoryText(row.attribute_name)}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${stateMeta.badgeClass}`}>
                              {stateMeta.label}
                            </span>
                          </td>
                          <td className="p-3 font-mono text-[#6B6058]">{safeCategoryText(row.column)}</td>
                          <td className="p-3 space-y-1">
                            {row.error_message && (
                              <p className="text-[#D7263D] font-medium whitespace-pre-line">
                                {row.error_message}
                              </p>
                            )}
                            {row.created_category_id !== null && row.created_category_id !== undefined && (
                              <p className="font-mono text-[11px] text-[#6B6058]">
                                Category #{safeCategoryText(row.created_category_id)}
                                {row.created_attribute_id !== null && row.created_attribute_id !== undefined
                                  ? ` · Attribute #${safeCategoryText(row.created_attribute_id)}`
                                  : ''}
                              </p>
                            )}
                            {!row.error_message &&
                              (row.created_category_id === null || row.created_category_id === undefined) && (
                                <span className="text-[#6B6058]">—</span>
                              )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {(hasPrevCategoryPage(rowsPage) || hasNextCategoryPage(rowsPage, rowsPageSize, rowsTotal)) && (
              <div className="flex items-center justify-end space-x-2">
                <button
                  type="button"
                  disabled={!hasPrevCategoryPage(rowsPage) || rowsLoading}
                  onClick={() => handleRowPageChange(rowsPage - 1)}
                  className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] text-xs font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <span className="text-xs font-bold text-[#6B6058]">Page {safeCategoryText(rowsPage, '1')}</span>
                <button
                  type="button"
                  disabled={!hasNextCategoryPage(rowsPage, rowsPageSize, rowsTotal) || rowsLoading}
                  onClick={() => handleRowPageChange(rowsPage + 1)}
                  className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] text-xs font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* History List */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-4" data-testid="category-import-history">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
              Import history
            </h2>
            <p className="text-xs text-[#6B6058]">
              Earlier category import jobs from the server.
            </p>
          </div>
          <button
            type="button"
            disabled={historyLoading}
            onClick={() => fetchHistory({ nextPage: historyPage })}
            className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF8F2] text-xs font-bold text-[#6B6058] inline-flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {/* History Filters */}
        <form onSubmit={handleHistoryFilterSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="cat-history-status" className="block text-[11px] font-bold text-[#6B6058] mb-1">
              Status
            </label>
            <select
              id="cat-history-status"
              value={historyStatusFilter}
              onChange={(e) => setHistoryStatusFilter(e.target.value)}
              className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2 text-xs font-semibold bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
            >
              {CATEGORY_JOB_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="cat-history-uploader" className="block text-[11px] font-bold text-[#6B6058] mb-1">
              Uploader user ID
            </label>
            <input
              id="cat-history-uploader"
              type="text"
              placeholder="e.g. 1"
              value={historyUploaderFilter}
              onChange={(e) => setHistoryUploaderFilter(e.target.value)}
              className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2 text-xs bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
            />
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="submit"
              disabled={historyLoading}
              className="flex-1 px-3 py-2 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold inline-flex items-center justify-center space-x-1.5 cursor-pointer"
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filter</span>
            </button>
            <button
              type="button"
              disabled={historyLoading}
              onClick={handleHistoryReset}
              className="px-3 py-2 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
            >
              Reset
            </button>
          </div>
        </form>

        {historyError && (
          <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-medium">
            {historyError}
          </div>
        )}

        {historyLoading ? (
          <div className="p-8 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#FA661C] mx-auto" />
          </div>
        ) : historyJobs.length === 0 ? (
          <p className="text-xs text-[#6B6058]">No category import jobs found.</p>
        ) : (
          <>
            <div className="overflow-x-auto border border-[#EAE3DC] rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FFF8F2] text-[#FA661C] border-b border-[#EAE3DC]">
                    <th className="p-3 font-bold">Job ID</th>
                    <th className="p-3 font-bold">File</th>
                    <th className="p-3 font-bold">Status</th>
                    <th className="p-3 font-bold">Total rows</th>
                    <th className="p-3 font-bold">Categories</th>
                    <th className="p-3 font-bold">Attributes</th>
                    <th className="p-3 font-bold">Options</th>
                    <th className="p-3 font-bold">Failed</th>
                    <th className="p-3 font-bold">Uploader</th>
                    <th className="p-3 font-bold">Created at</th>
                    <th className="p-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE3DC]">
                  {historyJobs.map((job) => {
                    const meta = getCategoryJobStatusMeta(job.status);
                    return (
                      <tr key={job.id} className="hover:bg-[#FFF8F2]/30">
                        <td className="p-3 font-mono font-bold">#{safeCategoryText(job.id)}</td>
                        <td className="p-3">{safeCategoryText(job.original_filename)}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="p-3">{safeCategoryText(job.total_rows, '0')}</td>
                        <td className="p-3">{safeCategoryText(job.categories_created, '0')}</td>
                        <td className="p-3">{safeCategoryText(job.attributes_created, '0')}</td>
                        <td className="p-3">{safeCategoryText(job.options_created, '0')}</td>
                        <td className="p-3">{safeCategoryText(job.failed_count, '0')}</td>
                        <td className="p-3">{getUploaderDisplay(job)}</td>
                        <td className="p-3 text-[#6B6058]">{safeCategoryText(job.created_at)}</td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/category-import/${job.id}`)}
                            className="text-[#FA661C] font-extrabold hover:underline cursor-pointer"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-[#6B6058]">
              <span>
                Page {safeCategoryText(historyPage, '1')} · Total jobs: {safeCategoryText(historyTotal, '0')}
              </span>
              {(hasPrevCategoryPage(historyPage) || hasNextCategoryPage(historyPage, historyPageSize, historyTotal)) && (
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    disabled={!hasPrevCategoryPage(historyPage) || historyLoading}
                    onClick={() => fetchHistory({ nextPage: historyPage - 1 })}
                    className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] text-xs font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasNextCategoryPage(historyPage, historyPageSize, historyTotal) || historyLoading}
                    onClick={() => fetchHistory({ nextPage: historyPage + 1 })}
                    className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] text-xs font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Native <dialog>: Confirm Import */}
      <dialog
        ref={confirmDialogRef}
        aria-label="Confirm category import"
        onCancel={(e) => {
          e.preventDefault();
          if (!confirmInFlight) setConfirmMode(null);
        }}
        className="rounded-3xl border border-[#EAE3DC] p-0 max-w-md w-full backdrop:bg-black/50"
      >
        <div className="p-6 space-y-4">
          <h3 className="font-['Outfit'] font-black text-lg text-[#1A2420]">
            {confirmMode === 'valid_only' ? 'Import valid branches only' : 'Start category import'}
          </h3>
          <p className="text-xs text-[#6B6058] leading-relaxed">
            {confirmMode === 'valid_only'
              ? 'Invalid rows will be skipped and listed in an error file. Only valid category branches will be created as INACTIVE. Existing categories are not changed. You will review and activate them afterwards.'
              : 'This creates the new categories, attributes and options as INACTIVE. Existing categories are not changed. You will review and activate them afterwards.'}
          </p>

          {confirmError && (
            <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-semibold">
              {confirmError}
            </div>
          )}

          <div className="flex items-center justify-end space-x-2 pt-2">
            <button
              type="button"
              disabled={confirmInFlight}
              onClick={() => setConfirmMode(null)}
              className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={confirmInFlight}
              onClick={handleConfirmImport}
              className="px-4 py-2 rounded-xl bg-[#FA661C] hover:bg-[#E0530B] text-white text-xs font-extrabold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              {confirmInFlight && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{confirmMode === 'valid_only' ? 'Confirm valid branches' : 'Confirm import'}</span>
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog>: Cancel Upload */}
      <dialog
        ref={cancelDialogRef}
        aria-label="Cancel category upload"
        onCancel={(e) => {
          e.preventDefault();
          if (!cancelInFlight) setCancelDialogOpen(false);
        }}
        className="rounded-3xl border border-[#EAE3DC] p-0 max-w-md w-full backdrop:bg-black/50"
      >
        <div className="p-6 space-y-4">
          <h3 className="font-['Outfit'] font-black text-lg text-[#1A2420]">
            Cancel this upload?
          </h3>
          <p className="text-xs text-[#6B6058] leading-relaxed">
            No categories or attributes will be created from this upload.
          </p>

          {cancelError && (
            <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-semibold">
              {cancelError}
            </div>
          )}

          <div className="flex items-center justify-end space-x-2 pt-2">
            <button
              type="button"
              disabled={cancelInFlight}
              onClick={() => setCancelDialogOpen(false)}
              className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Keep upload
            </button>
            <button
              type="button"
              disabled={cancelInFlight}
              onClick={handleCancelUpload}
              className="px-4 py-2 rounded-xl bg-[#D7263D] hover:bg-[#B51E31] text-white text-xs font-extrabold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              {cancelInFlight && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Cancel upload</span>
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog>: Confirm Activation */}
      <dialog
        ref={activateDialogRef}
        aria-label="Confirm category activation"
        onCancel={(e) => {
          e.preventDefault();
          if (!activateInFlight) setActivateMode(null);
        }}
        className="rounded-3xl border border-[#EAE3DC] p-0 max-w-md w-full backdrop:bg-black/50"
      >
        <div className="p-6 space-y-4">
          <h3 className="font-['Outfit'] font-black text-lg text-[#1A2420]">
            Activate imported categories
          </h3>
          <p className="text-xs text-[#6B6058] leading-relaxed">
            Activating makes these categories visible to customers and sellers. Make sure commission rules exist for them first.
          </p>

          {activateError && (
            <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-semibold">
              {activateError}
            </div>
          )}

          <div className="flex items-center justify-end space-x-2 pt-2">
            <button
              type="button"
              disabled={activateInFlight}
              onClick={() => setActivateMode(null)}
              className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Close
            </button>
            <button
              type="button"
              disabled={activateInFlight}
              onClick={handleActivateConfirm}
              className="px-4 py-2 rounded-xl bg-[#FA661C] hover:bg-[#E0530B] text-white text-xs font-extrabold inline-flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              {activateInFlight && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Confirm activation</span>
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}

