import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Upload,
  Download,
  FileSpreadsheet,
  ArrowLeft,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  XCircle,
  RefreshCw,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Info,
  Clock,
} from 'lucide-react';
import { apiRequest, fetchProtectedFileWithMeta } from '../../../utils/api';
import { useAuth } from '../../../context/AuthContext';
import {
  BULK_TEMPLATE_NOTES,
  getBulkJobStatusMeta,
  getBulkRowStateMeta,
  isBulkImportFinalStatus,
  canCancelBulkImport,
  safeText,
  hasErrorFileRows,
  hasValidGroups,
  formatChecklistItems,
  flattenCategoriesForPicker,
  parseBulkImportError,
  saveBlobAsFile,
  hasNextServerPage,
  hasPrevServerPage,
} from '../../../utils/bulkImportUtils';

const POLL_INTERVAL_MS = 3000;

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

export default function SellerBulkUploadView({ initialJobId = null }) {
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
  const [checkingFeature, setCheckingFeature] = useState(true);
  const [featureDisabled, setFeatureDisabled] = useState(false);
  const [forbiddenMessage, setForbiddenMessage] = useState('');

  // Step 1: Categories & Template Guide
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [guide, setGuide] = useState(null);
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideError, setGuideError] = useState('');
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [templateDownloadError, setTemplateDownloadError] = useState('');

  // Step 2: Upload & Preview
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadBannerError, setUploadBannerError] = useState('');
  const [uploadFieldError, setUploadFieldError] = useState('');

  // Active Job & Rows State
  const [activeJob, setActiveJob] = useState(null);
  const [jobLoading, setJobLoading] = useState(false);
  const [jobLoadError, setJobLoadError] = useState('');
  const [rows, setRows] = useState([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [rowsError, setRowsError] = useState('');
  const [rowStateFilter, setRowStateFilter] = useState('');
  const [rowsPage, setRowsPage] = useState(1);
  const [rowsPageSize, setRowsPageSize] = useState(100);
  const [rowsTotal, setRowsTotal] = useState(0);

  // Step 3: Confirm / Cancel / Errors CSV
  const confirmDialogRef = useRef(null);
  const cancelDialogRef = useRef(null);
  const [confirmMode, setConfirmMode] = useState(null); // 'all' | 'valid_only' | null
  const [confirmInFlight, setConfirmInFlight] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelInFlight, setCancelInFlight] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [downloadingErrors, setDownloadingErrors] = useState(false);
  const [errorsDownloadError, setErrorsDownloadError] = useState('');

  // Server-backed My Imports list (paginated as sent; no localStorage)
  const [myJobs, setMyJobs] = useState([]);
  const [myJobsPage, setMyJobsPage] = useState(1);
  const [myJobsPageSize, setMyJobsPageSize] = useState(100);
  const [myJobsTotal, setMyJobsTotal] = useState(0);
  const [myJobsLoading, setMyJobsLoading] = useState(false);
  const [myJobsError, setMyJobsError] = useState('');

  // Fetch paginated server list of seller's own jobs
  const fetchMyJobs = useCallback(
    async (pageNum = 1, { silentErrors = false } = {}) => {
      setMyJobsLoading(true);
      if (!silentErrors) setMyJobsError('');
      try {
        const data = await apiRequest(`/api/products/vendor/bulk-imports/?page=${encodeURIComponent(pageNum)}`);
        setMyJobs(Array.isArray(data?.jobs) ? data.jobs : []);
        setMyJobsPage(Number(data?.page) || pageNum);
        setMyJobsPageSize(Number(data?.page_size) || 100);
        setMyJobsTotal(Number(data?.total) || 0);
        return { ok: true, data };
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
          const parsed = parseBulkImportError(err, 'An approved, active seller is required to import products.');
          setForbiddenMessage(parsed.general);
          return { ok: false, status: 403 };
        }
        if (!silentErrors) {
          const parsed = parseBulkImportError(err, 'Unable to load your imports.');
          setMyJobsError(parsed.general);
        }
        return { ok: false, status: err?.status || 0 };
      } finally {
        setMyJobsLoading(false);
      }
    },
    [handleUnauthorized]
  );

  // Load rows from server for a given job, state filter, and page
  const fetchJobRows = useCallback(
    async (jobId, stateFilter = '', pageNum = 1) => {
      if (!jobId) return;
      setRowsLoading(true);
      setRowsError('');
      try {
        const params = new URLSearchParams();
        params.set('page', String(pageNum));
        if (stateFilter) {
          params.set('state', stateFilter);
        }
        const data = await apiRequest(`/api/products/vendor/bulk-imports/${jobId}/rows/?${params.toString()}`);
        setRows(Array.isArray(data?.rows) ? data.rows : []);
        setRowsPage(Number(data?.page) || pageNum);
        setRowsPageSize(Number(data?.page_size) || 100);
        setRowsTotal(Number(data?.total) || 0);
      } catch (err) {
        if (err?.status === 401) {
          await handleUnauthorized();
          return;
        }
        const parsed = parseBulkImportError(err, 'Unable to load import rows.');
        setRowsError(parsed.general);
      } finally {
        setRowsLoading(false);
      }
    },
    [handleUnauthorized]
  );

  // Load a specific job by ID
  const loadJobById = useCallback(
    async (jobId, { syncUrl = false } = {}) => {
      if (!jobId) return;
      setJobLoading(true);
      setJobLoadError('');
      setConfirmError('');
      setCancelError('');
      setErrorsDownloadError('');
      try {
        const jobData = await apiRequest(`/api/products/vendor/bulk-imports/${jobId}/`);
        setActiveJob(jobData);
        setRowStateFilter('');
        setRowsPage(1);
        if (syncUrl) {
          navigate(`/seller/products/bulk-upload/${jobData.job_id}`, { replace: true });
        }
        await fetchJobRows(jobData.job_id, '', 1);
      } catch (err) {
        if (err?.status === 401) {
          await handleUnauthorized();
          return;
        }
        if (err?.status === 403) {
          const parsed = parseBulkImportError(err, 'You do not have permission to view this import.');
          setForbiddenMessage(parsed.general);
          return;
        }
        if (err?.status === 404) {
          setJobLoadError('Import job not found.');
          setActiveJob(null);
          setRows([]);
          return;
        }
        const parsed = parseBulkImportError(err, 'Unable to load import job.');
        setJobLoadError(parsed.general);
      } finally {
        setJobLoading(false);
      }
    },
    [fetchJobRows, handleUnauthorized, navigate]
  );

  // Initial mount: fetch seller job list (also probes 404/403 switch), load categories + optional initialJobId
  useEffect(() => {
    let active = true;
    async function init() {
      setCheckingFeature(true);
      setFeatureDisabled(false);
      setForbiddenMessage('');

      const listResult = await fetchMyJobs(1);
      if (!active) return;

      if (!listResult.ok && (listResult.status === 401 || listResult.status === 404 || listResult.status === 403)) {
        setCheckingFeature(false);
        return;
      }

      setCheckingFeature(false);

      setCategoriesLoading(true);
      try {
        const catData = await apiRequest('/api/products/categories/');
        if (active) {
          const tree = Array.isArray(catData) ? catData : Array.isArray(catData?.results) ? catData.results : [];
          setCategories(flattenCategoriesForPicker(tree));
        }
      } catch {
        if (active) setCategories([]);
      } finally {
        if (active) setCategoriesLoading(false);
      }

      if (active && initialJobId) {
        await loadJobById(initialJobId);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [initialJobId, fetchMyJobs, loadJobById]);

  // Load template guide whenever category changes
  useEffect(() => {
    let active = true;
    if (!selectedCategoryId) {
      setGuide(null);
      setGuideError('');
      return;
    }

    async function loadGuide() {
      setGuideLoading(true);
      setGuideError('');
      setTemplateDownloadError('');
      try {
        const data = await apiRequest(
          `/api/products/vendor/bulk-imports/template/guide/?category_id=${encodeURIComponent(selectedCategoryId)}`
        );
        if (active) {
          setGuide(data);
        }
      } catch (err) {
        if (!active) return;
        if (err?.status === 401) {
          await handleUnauthorized();
          return;
        }
        const parsed = parseBulkImportError(err, 'Unable to load template guide.');
        setGuideError(parsed.general);
        setGuide(null);
      } finally {
        if (active) setGuideLoading(false);
      }
    }

    loadGuide();
    return () => {
      active = false;
    };
  }, [selectedCategoryId, handleUnauthorized]);

  // Poll job status while status === 'importing'; stop on final status or unmount
  const pollingJobId = activeJob?.status === 'importing' ? activeJob.job_id : null;
  useEffect(() => {
    if (!pollingJobId) return undefined;

    let cancelled = false;
    let timerId = null;

    const scheduleNext = () => {
      if (cancelled) return;
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        try {
          const updated = await apiRequest(`/api/products/vendor/bulk-imports/${pollingJobId}/`);
          if (cancelled) return;
          setActiveJob(updated);
          if (isBulkImportFinalStatus(updated?.status)) {
            await fetchJobRows(pollingJobId, '', 1);
            await fetchMyJobs(1, { silentErrors: true });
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
  }, [pollingJobId, fetchJobRows, fetchMyJobs, handleUnauthorized]);

  // Sync native confirm dialog
  useEffect(() => {
    const dialogEl = confirmDialogRef.current;
    if (!dialogEl) return;
    if (confirmMode) {
      openNativeDialog(dialogEl);
    } else {
      closeNativeDialog(dialogEl);
    }
  }, [confirmMode]);

  // Sync native cancel dialog
  useEffect(() => {
    const dialogEl = cancelDialogRef.current;
    if (!dialogEl) return;
    if (cancelDialogOpen) {
      openNativeDialog(dialogEl);
    } else {
      closeNativeDialog(dialogEl);
    }
  }, [cancelDialogOpen]);

  // Step 1: Authenticated Template Download
  const handleDownloadTemplate = async () => {
    if (!selectedCategoryId || downloadingTemplate) return;
    setDownloadingTemplate(true);
    setTemplateDownloadError('');
    try {
      const { blob, filename } = await fetchProtectedFileWithMeta(
        `/api/products/vendor/bulk-imports/template/?category_id=${encodeURIComponent(selectedCategoryId)}`
      );
      saveBlobAsFile(blob, filename, `product-template-category-${selectedCategoryId}.csv`);
    } catch (err) {
      if (err?.status === 401) {
        await handleUnauthorized();
        return;
      }
      const parsed = parseBulkImportError(err, 'Unable to download template.');
      setTemplateDownloadError(parsed.general);
    } finally {
      setDownloadingTemplate(false);
    }
  };

  // Step 2: Upload & Check CSV
  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (uploading) return;
    setUploadBannerError('');
    setUploadFieldError('');
    setConfirmError('');
    setCancelError('');
    setErrorsDownloadError('');

    if (!selectedFile) {
      setUploadFieldError('Please select a CSV file.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      const data = await apiRequest('/api/products/vendor/bulk-imports/', {
        method: 'POST',
        body: formData,
      });
      setActiveJob(data);
      setRowStateFilter('');
      setRowsPage(1);
      setRowsPageSize(100);
      setRows(Array.isArray(data?.rows) ? data.rows : []);
      setRowsTotal(Number(data?.total_count) || 0);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (data?.job_id !== undefined && data?.job_id !== null) {
        navigate(`/seller/products/bulk-upload/${data.job_id}`, { replace: true });
      }
      await fetchMyJobs(1, { silentErrors: true });
    } catch (err) {
      if (err?.status === 401) {
        await handleUnauthorized();
        return;
      }
      if (err?.status === 403) {
        const parsed = parseBulkImportError(err, 'An approved, active seller is required to import products.');
        setUploadBannerError(parsed.general);
        return;
      }
      const parsed = parseBulkImportError(err, 'Upload failed.');
      if (parsed.fieldErrors.file) {
        setUploadFieldError(parsed.fieldErrors.file);
      }
      if (parsed.general) {
        setUploadBannerError(parsed.general);
      } else if (!parsed.fieldErrors.file) {
        const firstField = Object.values(parsed.fieldErrors)[0];
        if (firstField) setUploadBannerError(firstField);
      }
    } finally {
      setUploading(false);
    }
  };

  // Row filter & pagination handlers
  const handleRowFilterChange = async (newState) => {
    if (!activeJob) return;
    setRowStateFilter(newState);
    setRowsPage(1);
    await fetchJobRows(activeJob.job_id, newState, 1);
  };

  const handleRowPageChange = async (nextPage) => {
    if (!activeJob || rowsLoading) return;
    await fetchJobRows(activeJob.job_id, rowStateFilter, nextPage);
  };

  // Step 3: Confirm Import (full or valid-only)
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
      const res = await apiRequest(`/api/products/vendor/bulk-imports/${activeJob.job_id}/confirm/`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setActiveJob({
        ...activeJob,
        status: res?.status || 'importing',
        ...(res?.valid_groups !== undefined ? { valid_groups: res.valid_groups } : {}),
      });
      setConfirmMode(null);
      await fetchMyJobs(myJobsPage, { silentErrors: true });
    } catch (err) {
      if (err?.status === 401) {
        setConfirmMode(null);
        await handleUnauthorized();
        return;
      }
      const parsed = parseBulkImportError(err, 'Unable to start import.');
      setConfirmError(parsed.general || Object.values(parsed.fieldErrors)[0] || 'Unable to start import.');
    } finally {
      setConfirmInFlight(false);
    }
  };

  // Step 3: Cancel Upload
  const handleCancelUpload = async () => {
    if (!activeJob || cancelInFlight) return;
    setCancelInFlight(true);
    setCancelError('');
    try {
      const res = await apiRequest(`/api/products/vendor/bulk-imports/${activeJob.job_id}/cancel/`, {
        method: 'POST',
      });
      setActiveJob({
        ...activeJob,
        status: res?.status || 'cancelled',
      });
      setCancelDialogOpen(false);
      await fetchMyJobs(myJobsPage, { silentErrors: true });
    } catch (err) {
      if (err?.status === 401) {
        setCancelDialogOpen(false);
        await handleUnauthorized();
        return;
      }
      const parsed = parseBulkImportError(err, 'Unable to cancel upload.');
      setCancelError(parsed.general);
    } finally {
      setCancelInFlight(false);
    }
  };

  // Errors CSV download (authenticated blob)
  const handleDownloadErrors = async () => {
    if (!activeJob || downloadingErrors) return;
    setDownloadingErrors(true);
    setErrorsDownloadError('');
    try {
      const { blob, filename } = await fetchProtectedFileWithMeta(
        `/api/products/vendor/bulk-imports/${activeJob.job_id}/errors.csv`
      );
      saveBlobAsFile(blob, filename, `bulk-import-${activeJob.job_id}-errors.csv`);
    } catch (err) {
      if (err?.status === 401) {
        await handleUnauthorized();
        return;
      }
      const parsed = parseBulkImportError(err, 'Unable to download error file.');
      setErrorsDownloadError(parsed.general);
    } finally {
      setDownloadingErrors(false);
    }
  };

  const handleUploadCorrectedClick = () => {
    setUploadBannerError('');
    setUploadFieldError('');
    if (fileInputRef.current) {
      fileInputRef.current.focus();
    }
  };

  // Loading state while probing feature availability
  if (checkingFeature) {
    return (
      <section className="bg-white p-10 rounded-3xl border border-[#EAE3DC] text-center space-y-3">
        <Loader2 className="w-7 h-7 text-[#FA661C] animate-spin mx-auto" />
        <p className="text-xs font-extrabold text-[#FA661C]">Loading bulk product upload...</p>
      </section>
    );
  }

  // Quietly hide when feature switch is OFF (404)
  if (featureDisabled) {
    return (
      <section className="bg-white p-8 rounded-3xl border border-[#EAE3DC] text-center space-y-3" data-testid="bulk-upload-unavailable">
        <p className="text-sm font-bold text-[#1A2420]">This feature is not turned on yet.</p>
        <div>
          <Link
            to="/seller/products"
            className="inline-flex items-center space-x-1.5 text-xs font-extrabold text-[#FA661C] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Products</span>
          </Link>
        </div>
      </section>
    );
  }

  // Forbidden (unapproved / inactive seller)
  if (forbiddenMessage) {
    return (
      <section className="bg-white p-8 rounded-3xl border border-[#EAE3DC] space-y-4">
        <div role="alert" className="p-4 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-2xl flex items-start space-x-3 text-xs text-[#D7263D]">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-sm">Bulk upload unavailable</p>
            <p className="mt-0.5">{forbiddenMessage}</p>
          </div>
        </div>
        <Link
          to="/seller/products"
          className="inline-flex items-center space-x-1.5 text-xs font-extrabold text-[#FA661C] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Products</span>
        </Link>
      </section>
    );
  }

  const jobStatusMeta = activeJob ? getBulkJobStatusMeta(activeJob.status) : null;
  const isPostImportState = activeJob && ['importing', 'completed', 'completed_with_errors', 'failed'].includes(activeJob.status);
  const availableStateFilters = isPostImportState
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

  const hasValidProducts = hasValidGroups(activeJob);
  const validGroupsDisplay =
    activeJob && activeJob.valid_groups !== null && activeJob.valid_groups !== undefined
      ? String(activeJob.valid_groups)
      : null;

  const canStartFullImport = activeJob?.status === 'validated';
  const canStartValidOnlyImport = activeJob?.status === 'validation_failed' && hasValidProducts;
  const isNothingValid = activeJob?.status === 'validation_failed' && !hasValidProducts;
  const showErrorDownload = activeJob && hasErrorFileRows(activeJob);
  const showCancelButton = activeJob && canCancelBulkImport(activeJob.status);

  return (
    <section className="space-y-6 text-sm animate-reveal">
      {/* Header */}
      <div className="bg-white p-5 rounded-3xl border border-[#EAE3DC] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/seller/products"
            className="inline-flex items-center space-x-1.5 text-xs font-bold text-[#6B6058] hover:text-[#FA661C]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Products</span>
          </Link>
          <h1 className="text-xl sm:text-2xl font-black text-[#FA661C] tracking-tight font-['Outfit']">
            Bulk Product Upload
          </h1>
          <p className="text-xs text-[#6B6058]">
            Upload a CSV file to create draft products. Add product images and submit them for review afterwards.
          </p>
        </div>
      </div>

      {/* Step 1: Get the template */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-4">
        <div className="flex items-center space-x-2.5">
          <span className="w-6 h-6 rounded-full bg-[#FFF3EC] text-[#FA661C] text-xs font-black flex items-center justify-center border border-[#FA661C]/30">
            1
          </span>
          <h2 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
            Get the template
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div className="md:col-span-2 space-y-2">
            <div>
              <label htmlFor="bulk-template-category-search" className="block text-xs font-bold text-[#6B6058] mb-1.5">
                Category
              </label>
              <input
                id="bulk-template-category-search"
                type="text"
                aria-label="Search template category"
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                disabled={categoriesLoading}
                placeholder="Search category by name or path..."
                className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2 text-xs text-[#1A2420] bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
              />
            </div>
            <select
              id="bulk-template-category"
              aria-label="Template category"
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
              disabled={categoriesLoading}
              className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2.5 text-xs font-semibold text-[#1A2420] bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
            >
              <option value="">
                {categoriesLoading ? 'Loading categories...' : 'Select a category'}
              </option>
              {categories
                .filter((cat) => {
                  const q = categorySearch.trim().toLowerCase();
                  if (!q) return true;
                  return cat.label.toLowerCase().includes(q) || String(cat.id) === String(selectedCategoryId);
                })
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}{cat.hasChildren ? ' (has sub-categories)' : ''}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              disabled={!selectedCategoryId || downloadingTemplate}
              className="w-full px-4 py-2.5 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-extrabold flex items-center justify-center space-x-2 transition-all cursor-pointer"
            >
              {downloadingTemplate ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Downloading...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download template</span>
                </>
              )}
            </button>
          </div>
        </div>

        {templateDownloadError && (
          <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-medium flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{templateDownloadError}</span>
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
            {BULK_TEMPLATE_NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>

          {guideLoading && (
            <div className="flex items-center space-x-2 text-xs text-[#6B6058] pt-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#FA661C]" />
              <span>Loading category guide...</span>
            </div>
          )}

          {guideError && (
            <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-medium">
              {guideError}
            </div>
          )}

          {guide && !guideLoading && (
            <div className="pt-2 space-y-3 border-t border-[#EAE3DC]">
              {guide.warning && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>{guide.warning}</span>
                </div>
              )}

              <div>
                <p className="text-xs font-bold text-[#1A2420] mb-1.5">
                  Template columns for {safeText(guide.category)} (Category #{safeText(guide.category_id)}):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {Array.isArray(guide.columns) &&
                    guide.columns.map((col) => (
                      <span
                        key={col}
                        className="px-2 py-0.5 rounded-lg bg-white border border-[#EAE3DC] font-mono text-[11px] text-[#1A2420]"
                      >
                        {col}
                      </span>
                    ))}
                </div>
              </div>

              {Array.isArray(guide.attributes) && guide.attributes.length > 0 && (
                <div className="overflow-x-auto bg-white rounded-xl border border-[#EAE3DC]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#FFF3EC] text-[#FA661C] border-b border-[#EAE3DC]">
                        <th className="p-2.5 font-bold">Attribute</th>
                        <th className="p-2.5 font-bold">Required</th>
                        <th className="p-2.5 font-bold">Variation</th>
                        <th className="p-2.5 font-bold">Allowed options</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE3DC]">
                      {guide.attributes.map((attr) => (
                        <tr key={attr.id ?? attr.name}>
                          <td className="p-2.5 font-semibold text-[#1A2420]">{safeText(attr.name)}</td>
                          <td className="p-2.5">{attr.required ? 'Yes' : 'No'}</td>
                          <td className="p-2.5">{attr.variation ? 'Yes' : 'No'}</td>
                          <td className="p-2.5 text-[#6B6058]">
                            {Array.isArray(attr.allowed_options) && attr.allowed_options.length > 0
                              ? attr.allowed_options.join(', ')
                              : 'Any text'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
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
              <label htmlFor="bulk-csv-file" className="block text-xs font-bold text-[#6B6058] mb-1.5">
                CSV file (.csv)
              </label>
              <input
                ref={fileInputRef}
                id="bulk-csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setSelectedFile(file);
                  setUploadFieldError('');
                  setUploadBannerError('');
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
            <div role="alert" className="p-3.5 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-2xl text-xs text-[#D7263D] font-semibold flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{uploadBannerError}</span>
            </div>
          )}
        </form>
      </div>

      {/* Job Load Error */}
      {jobLoadError && (
        <div role="alert" className="p-4 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-2xl text-xs text-[#D7263D] font-semibold flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{jobLoadError}</span>
        </div>
      )}

      {jobLoading && (
        <div className="bg-white p-8 rounded-3xl border border-[#EAE3DC] text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-[#FA661C] mx-auto" />
          <p className="text-xs font-bold text-[#6B6058]">Loading import job...</p>
        </div>
      )}

      {/* Steps 3 & 4: Active Job Preview, Confirm, Progress & Result */}
      {activeJob && !jobLoading && (
        <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-5" data-testid="bulk-import-job-panel">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EAE3DC]">
            <div className="space-y-1">
              <div className="flex items-center flex-wrap gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#FA661C]" />
                <h2 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
                  Import Job #{safeText(activeJob.job_id)}
                </h2>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${jobStatusMeta.badgeClass}`}>
                  {jobStatusMeta.label}
                </span>
              </div>
              <p className="text-xs text-[#6B6058]">
                File: <span className="font-semibold text-[#1A2420]">{safeText(activeJob.original_filename)}</span>
                {activeJob.created_at ? ` · Created: ${safeText(activeJob.created_at)}` : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => loadJobById(activeJob.job_id)}
              disabled={jobLoading}
              className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF8F2] text-xs font-bold text-[#6B6058] inline-flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {/* Server Counts (displayed verbatim, zero browser maths) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 rounded-2xl bg-[#FFF8F2] border border-[#EAE3DC]">
              <p className="text-[11px] font-bold text-[#6B6058] uppercase">Total rows</p>
              <p className="text-lg font-black text-[#1A2420]" data-testid="job-total-count">
                {safeText(activeJob.total_count, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <p className="text-[11px] font-bold text-emerald-800 uppercase">Valid</p>
              <p className="text-lg font-black text-emerald-700" data-testid="job-valid-count">
                {safeText(activeJob.valid_count, '0')}
              </p>
            </div>
            {validGroupsDisplay !== null && (
              <div className="p-3 rounded-2xl bg-[#FFF3EC] border border-[#FA661C]/30" data-testid="job-valid-groups-card">
                <p className="text-[11px] font-bold text-[#FA661C] uppercase">Valid products</p>
                <p className="text-sm font-black text-[#1A2420] mt-1" data-testid="job-valid-groups">
                  Valid products: {validGroupsDisplay}
                </p>
              </div>
            )}
            <div className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200">
              <p className="text-[11px] font-bold text-rose-800 uppercase">Failed</p>
              <p className="text-lg font-black text-rose-700" data-testid="job-failed-count">
                {safeText(activeJob.failed_count, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50/40 border border-[#EAE3DC]">
              <p className="text-[11px] font-bold text-[#6B6058] uppercase">Created</p>
              <p className="text-lg font-black text-[#1A2420]" data-testid="job-created-count">
                {safeText(activeJob.created_count, '0')}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50/50 border border-[#EAE3DC]">
              <p className="text-[11px] font-bold text-[#6B6058] uppercase">Skipped</p>
              <p className="text-lg font-black text-[#1A2420]" data-testid="job-skipped-count">
                {safeText(activeJob.skipped_count, '0')}
              </p>
            </div>
          </div>

          {/* Neutral Queued / Running Banner when status === 'importing' */}
          {activeJob.status === 'importing' && (
            <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex items-start space-x-3" data-testid="importing-status-banner">
              <Clock className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Import in progress</p>
                <p>
                  Your import is queued or running. This can take a few minutes. You can leave this page and come back; your job stays in your imports list.
                </p>
              </div>
            </div>
          )}

          {/* Completed Summary Banner */}
          {activeJob.status === 'completed' && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start space-x-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Import completed</p>
                <p>Your products were added as drafts. Open each draft below to add images and submit it for review.</p>
              </div>
            </div>
          )}

          {activeJob.status === 'completed_with_errors' && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start space-x-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Import completed with errors</p>
                <p>Valid products were added as drafts. Download the error file to review rows that were not imported.</p>
              </div>
            </div>
          )}

          {/* Failure Summary Banner (for failed status or parse errors) */}
          {activeJob.failure_summary && (
            <div role="alert" className="p-4 rounded-2xl bg-[#FDE8EA] border border-[#D7263D]/40 text-xs text-[#D7263D] font-semibold flex items-start space-x-2.5">
              <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{activeJob.failure_summary}</span>
            </div>
          )}

          {/* Action Buttons (Step 3 / Step 4) */}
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

            {canStartValidOnlyImport && (
              <button
                type="button"
                disabled={confirmInFlight || cancelInFlight}
                onClick={() => {
                  setConfirmError('');
                  setConfirmMode('valid_only');
                }}
                className="px-4 py-2.5 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Import valid products only
              </button>
            )}

            {showErrorDownload && (
              <button
                type="button"
                disabled={downloadingErrors}
                onClick={handleDownloadErrors}
                className="px-4 py-2.5 bg-white hover:bg-[#FFF8F2] disabled:opacity-50 text-[#1A2420] border border-[#EAE3DC] rounded-xl text-xs font-extrabold inline-flex items-center space-x-1.5 cursor-pointer"
              >
                {downloadingErrors ? (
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
                onClick={handleUploadCorrectedClick}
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

          {/* Row Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAE3DC]">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter rows by state">
              {availableStateFilters.map((opt) => (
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

            <div className="text-xs text-[#6B6058] font-medium">
              Page {safeText(rowsPage, '1')} · Matching rows: {safeText(rowsTotal, '0')}
            </div>
          </div>

          {rowsError && (
            <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-medium">
              {rowsError}
            </div>
          )}

          {/* Rows Table */}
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
                    <th className="p-3 font-bold">Product key</th>
                    <th className="p-3 font-bold">SKU</th>
                    <th className="p-3 font-bold">State</th>
                    <th className="p-3 font-bold">Column</th>
                    <th className="p-3 font-bold">Details / Next steps</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE3DC]">
                  {rows.map((row) => {
                    const stateMeta = getBulkRowStateMeta(row.state);
                    const checklistItems = formatChecklistItems(row.checklist);
                    return (
                      <tr key={row.row_number} className="hover:bg-[#FFF8F2]/30 align-top">
                        <td className="p-3 font-mono font-bold text-[#1A2420]">
                          {safeText(row.row_number)}
                        </td>
                        <td className="p-3 font-mono text-[#1A2420]">
                          {safeText(row.product_key)}
                        </td>
                        <td className="p-3 font-mono text-[#1A2420]">
                          {safeText(row.sku)}
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${stateMeta.badgeClass}`}>
                            {stateMeta.label}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-[#6B6058]">
                          {safeText(row.column)}
                        </td>
                        <td className="p-3 space-y-1.5">
                          {row.error_message && (
                            <p className="text-[#D7263D] font-medium whitespace-pre-line">
                              {row.error_message}
                            </p>
                          )}
                          {row.state === 'created' && row.product_id !== null && row.product_id !== undefined && (
                            <div className="space-y-1">
                              <Link
                                to={`/seller/products/${row.product_id}/edit`}
                                className="inline-flex items-center space-x-1 text-[#FA661C] font-extrabold hover:underline"
                              >
                                <span>Edit draft product #{safeText(row.product_id)}</span>
                                <ExternalLink className="w-3 h-3" />
                              </Link>
                              {checklistItems.length > 0 && (
                                <ul className="list-disc pl-4 text-[11px] text-[#6B6058] space-y-0.5">
                                  {checklistItems.map((item) => (
                                    <li key={item}>{item}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                          {!row.error_message && row.state !== 'created' && (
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

          {/* Server Pagination for Rows */}
          {(hasPrevServerPage(rowsPage) || hasNextServerPage(rowsPage, rowsPageSize, rowsTotal)) && (
            <div className="flex items-center justify-end space-x-2">
              <button
                type="button"
                disabled={!hasPrevServerPage(rowsPage) || rowsLoading}
                onClick={() => handleRowPageChange(rowsPage - 1)}
                className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] text-xs font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <span className="text-xs font-bold text-[#6B6058]">Page {safeText(rowsPage, '1')}</span>
              <button
                type="button"
                disabled={!hasNextServerPage(rowsPage, rowsPageSize, rowsTotal) || rowsLoading}
                onClick={() => handleRowPageChange(rowsPage + 1)}
                className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] text-xs font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* My Imports (server-backed paginated list, newest first) */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-4" data-testid="seller-my-imports">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
              My imports
            </h2>
            <p className="text-xs text-[#6B6058]">
              Your recent CSV product uploads, newest first.
            </p>
          </div>
          <button
            type="button"
            disabled={myJobsLoading}
            onClick={() => fetchMyJobs(myJobsPage)}
            className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF8F2] text-xs font-bold text-[#6B6058] inline-flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh list</span>
          </button>
        </div>

        {myJobsError && (
          <div role="alert" className="p-3 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-xl text-xs text-[#D7263D] font-medium">
            {myJobsError}
          </div>
        )}

        {myJobsLoading ? (
          <div className="p-6 text-center">
            <Loader2 className="w-5 h-5 animate-spin text-[#FA661C] mx-auto" />
          </div>
        ) : myJobs.length === 0 ? (
          <p className="text-xs text-[#6B6058]">You have not uploaded any CSV files yet.</p>
        ) : (
          <>
            <div className="overflow-x-auto border border-[#EAE3DC] rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FFF8F2] text-[#FA661C] border-b border-[#EAE3DC]">
                    <th className="p-3 font-bold">Job ID</th>
                    <th className="p-3 font-bold">File</th>
                    <th className="p-3 font-bold">Status</th>
                    <th className="p-3 font-bold">Total</th>
                    <th className="p-3 font-bold">Valid</th>
                    <th className="p-3 font-bold">Created</th>
                    <th className="p-3 font-bold">Skipped</th>
                    <th className="p-3 font-bold">Failed</th>
                    <th className="p-3 font-bold">Uploaded</th>
                    <th className="p-3 font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE3DC]">
                  {myJobs.map((item) => {
                    const meta = getBulkJobStatusMeta(item.status);
                    return (
                      <tr key={item.job_id} className="hover:bg-[#FFF8F2]/30">
                        <td className="p-3 font-mono font-bold">#{safeText(item.job_id)}</td>
                        <td className="p-3">{safeText(item.original_filename)}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="p-3">{safeText(item.total_count, '0')}</td>
                        <td className="p-3">{safeText(item.valid_count, '0')}</td>
                        <td className="p-3">{safeText(item.created_count, '0')}</td>
                        <td className="p-3">{safeText(item.skipped_count, '0')}</td>
                        <td className="p-3">{safeText(item.failed_count, '0')}</td>
                        <td className="p-3 text-[#6B6058]">{safeText(item.created_at)}</td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => loadJobById(item.job_id, { syncUrl: true })}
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
                Page {safeText(myJobsPage, '1')} · Total imports: {safeText(myJobsTotal, '0')}
              </span>
              {(hasPrevServerPage(myJobsPage) || hasNextServerPage(myJobsPage, myJobsPageSize, myJobsTotal)) && (
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    data-testid="my-imports-prev"
                    disabled={!hasPrevServerPage(myJobsPage) || myJobsLoading}
                    onClick={() => fetchMyJobs(myJobsPage - 1)}
                    className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] text-xs font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Previous</span>
                  </button>
                  <button
                    type="button"
                    data-testid="my-imports-next"
                    disabled={!hasNextServerPage(myJobsPage, myJobsPageSize, myJobsTotal) || myJobsLoading}
                    onClick={() => fetchMyJobs(myJobsPage + 1)}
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
        aria-label="Confirm bulk import"
        onCancel={(e) => {
          e.preventDefault();
          if (!confirmInFlight) setConfirmMode(null);
        }}
        className="rounded-3xl border border-[#EAE3DC] p-0 max-w-md w-full backdrop:bg-black/50"
      >
        <div className="p-6 space-y-4">
          <h3 className="font-['Outfit'] font-black text-lg text-[#1A2420]">
            {confirmMode === 'valid_only' ? 'Import valid products only' : 'Start import'}
          </h3>
          <p className="text-xs text-[#6B6058] leading-relaxed">
            {validGroupsDisplay !== null
              ? confirmMode === 'valid_only'
                ? `${validGroupsDisplay} products will be added as drafts. Invalid rows will be skipped and listed in an error file. You will add images and submit them for review afterwards.`
                : `${validGroupsDisplay} products will be added as drafts. You will add images and submit them for review afterwards.`
              : confirmMode === 'valid_only'
              ? 'Invalid rows will be skipped and listed in an error file. Only valid products will be added as drafts. You will add images and submit them for review afterwards.'
              : 'This adds the valid products as drafts. You will add images and submit them for review afterwards.'}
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
              <span>{confirmMode === 'valid_only' ? 'Confirm valid-only import' : 'Confirm import'}</span>
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog>: Cancel Upload */}
      <dialog
        ref={cancelDialogRef}
        aria-label="Cancel upload confirmation"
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
            No products will be created from this upload. You will be able to upload a new CSV file afterwards.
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
    </section>
  );
}
