import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileSpreadsheet,
  Download,
  Search,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  History,
  ShieldAlert,
  Play,
  Info,
  FileText,
} from 'lucide-react';
import { apiRequest, fetchProtectedFileWithMeta } from '../../../utils/api';
import { useAuth } from '../../../context/AuthContext';
import {
  normalizeReportFilter,
  buildInitialFilterValues,
  buildReportQueryParams,
  parseReportCenterError,
  formatReportCell,
  formatAppliedFilters,
  groupReportsByCategory,
  buildColumnGroupHeaderCells,
} from '../../../utils/reportCenterUtils';

const PAGE_SIZE_OPTIONS = ['25', '50', '100', '200'];

export default function ReportCenterModule({ reportKey = '' }) {
  const navigate = useNavigate();
  const { currentUser, logout } = useAuth();
  const isSuperuser = Boolean(currentUser?.is_superuser);

  const authRef = useRef({ logout, navigate });
  authRef.current = { logout, navigate };

  const handleUnauthorized = useCallback(async () => {
    if (authRef.current.logout) {
      await authRef.current.logout();
    }
    authRef.current.navigate('/login', { replace: true });
  }, []);

  // Registry state
  const [featureDisabled, setFeatureDisabled] = useState(false);
  const [forbiddenMessage, setForbiddenMessage] = useState('');
  const [reports, setReports] = useState([]);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Single report state
  const [filterValues, setFilterValues] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [previewGeneralError, setPreviewGeneralError] = useState('');
  const [previewForbiddenError, setPreviewForbiddenError] = useState('');
  const [previewRetryable, setPreviewRetryable] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Download state
  const [downloadingFormat, setDownloadingFormat] = useState(null); // 'csv' | 'xlsx' | null
  const [downloadError, setDownloadError] = useState('');

  // Download History state (superuser only)
  const [historyRows, setHistoryRows] = useState([]);
  const [historyCount, setHistoryCount] = useState(0);
  const [historyNext, setHistoryNext] = useState(null);
  const [historyPrev, setHistoryPrev] = useState(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyForbidden, setHistoryForbidden] = useState('');

  const fetchCatalogue = useCallback(async () => {
    setCatalogueLoading(true);
    setCatalogueError('');
    setForbiddenMessage('');
    try {
      const data = await apiRequest('/api/reports/center/');
      const list = Array.isArray(data?.reports) ? data.reports : [];
      setReports(list);
      setFeatureDisabled(false);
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
        setForbiddenMessage(
          err?.data?.detail || 'You do not have permission to view the Report Center.'
        );
        return;
      }
      setCatalogueError(
        err?.data?.detail || err?.message || 'Unable to load the report catalogue.'
      );
    } finally {
      setCatalogueLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    fetchCatalogue();
  }, [fetchCatalogue]);

  const isHistoryView = reportKey === 'downloads';
  const activeReport = useMemo(() => {
    if (!reportKey || isHistoryView) return null;
    return reports.find((r) => r.key === reportKey) || null;
  }, [reports, reportKey, isHistoryView]);

  const normalizedFilters = useMemo(() => {
    if (!activeReport || !Array.isArray(activeReport.filters)) return [];
    return activeReport.filters.map(normalizeReportFilter).filter(Boolean);
  }, [activeReport]);

  // Reset form and preview whenever active report changes
  useEffect(() => {
    if (!activeReport) return;
    setFilterValues(buildInitialFilterValues(activeReport.filters || []));
    setFieldErrors({});
    setPreviewGeneralError('');
    setPreviewForbiddenError('');
    setPreviewRetryable(false);
    setPreviewData(null);
    setPage(1);
    setPageSize(50);
    setDownloadError('');
  }, [activeReport?.key]);

  // Fetch download history when on /admin/report-center/downloads
  const fetchDownloadHistory = useCallback(
    async (requestedPage = historyPage) => {
      if (!isSuperuser) {
        setHistoryForbidden('Only superusers can view report download history.');
        return;
      }
      setHistoryLoading(true);
      setHistoryError('');
      setHistoryForbidden('');
      try {
        const qs = requestedPage > 1 ? `?page=${requestedPage}` : '';
        const data = await apiRequest(`/api/reports/center/downloads/${qs}`);
        const rows = Array.isArray(data?.results)
          ? data.results
          : Array.isArray(data)
          ? data
          : [];
        setHistoryRows(rows);
        setHistoryCount(typeof data?.count === 'number' ? data.count : rows.length);
        setHistoryNext(data?.next || null);
        setHistoryPrev(data?.previous || null);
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
          setHistoryForbidden(
            err?.data?.detail || 'Only superusers can view report download history.'
          );
          return;
        }
        setHistoryError(
          err?.data?.detail || err?.message || 'Unable to load report download history.'
        );
      } finally {
        setHistoryLoading(false);
      }
    },
    [historyPage, isSuperuser, handleUnauthorized]
  );

  useEffect(() => {
    if (isHistoryView && !featureDisabled) {
      fetchDownloadHistory(historyPage);
    }
  }, [isHistoryView, featureDisabled, historyPage, fetchDownloadHistory]);

  // Run report preview (`GET /api/reports/center/<key>/`)
  const runPreview = useCallback(
    async (targetPage = 1, targetPageSize = pageSize) => {
      if (!activeReport || previewLoading) return;
      setPreviewLoading(true);
      setFieldErrors({});
      setPreviewGeneralError('');
      setPreviewForbiddenError('');
      setPreviewRetryable(false);
      setDownloadError('');

      const knownKeys = normalizedFilters.map((f) => f.key);
      const params = buildReportQueryParams(activeReport.filters || [], filterValues, {
        page: targetPage,
        page_size: targetPageSize,
      });

      try {
        const data = await apiRequest(
          `/api/reports/center/${encodeURIComponent(activeReport.key)}/?${params.toString()}`
        );
        setPreviewData(data);
        setPage(typeof data?.page === 'number' ? data.page : targetPage);
        setPageSize(typeof data?.page_size === 'number' ? data.page_size : targetPageSize);
      } catch (err) {
        if (err?.status === 401) {
          await handleUnauthorized();
          return;
        }
        if (err?.status === 404) {
          const detailStr = String(err?.data?.detail || '');
          if (/unknown report/i.test(detailStr)) {
            setPreviewGeneralError(detailStr);
          } else {
            setFeatureDisabled(true);
          }
          return;
        }
        if (err?.status === 403) {
          setPreviewForbiddenError(
            err?.data?.detail || 'You do not have permission to run this report.'
          );
          return;
        }
        if (err?.status === 400) {
          const parsed = parseReportCenterError(err, [...knownKeys, 'page', 'page_size']);
          setFieldErrors(parsed.fieldErrors);
          if (parsed.generalError) {
            setPreviewGeneralError(parsed.generalError);
          }
          return;
        }
        setPreviewRetryable(true);
        setPreviewGeneralError(
          err?.data?.detail || err?.message || 'Unable to run report right now.'
        );
      } finally {
        setPreviewLoading(false);
      }
    },
    [activeReport, previewLoading, normalizedFilters, filterValues, pageSize, handleUnauthorized]
  );

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    runPreview(1, pageSize);
  };

  // Download CSV or Excel (`GET /api/reports/center/<key>/download/?format=csv|xlsx&...`)
  const handleDownload = async (fmt) => {
    if (!activeReport || downloadingFormat !== null) return;
    setDownloadingFormat(fmt);
    setDownloadError('');
    setFieldErrors({});
    setPreviewGeneralError('');

    const knownKeys = normalizedFilters.map((f) => f.key);
    const params = buildReportQueryParams(activeReport.filters || [], filterValues, {
      format: fmt,
    });

    try {
      const { blob, filename } = await fetchProtectedFileWithMeta(
        `/api/reports/center/${encodeURIComponent(activeReport.key)}/download/?${params.toString()}`
      );
      const fallbackName = `${activeReport.key}_${filterValues.date_from || 'start'}_to_${
        filterValues.date_to || 'end'
      }.${fmt}`;
      const downloadName = filename || fallbackName;

      const objectUrl = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = downloadName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch (err) {
      if (err?.status === 401) {
        await handleUnauthorized();
        return;
      }
      if (err?.status === 404) {
        const detailStr = String(err?.data?.detail || '');
        if (/unknown report/i.test(detailStr)) {
          setDownloadError(detailStr);
        } else {
          setFeatureDisabled(true);
        }
        return;
      }
      if (err?.status === 403) {
        setDownloadError(
          err?.data?.detail || 'You do not have permission to download this report.'
        );
        return;
      }
      const parsed = parseReportCenterError(err, [...knownKeys, 'format']);
      setFieldErrors(parsed.fieldErrors);
      const fieldMsgSummary = Object.values(parsed.fieldErrors).filter(Boolean).join(' ');
      setDownloadError(
        parsed.generalError || fieldMsgSummary || err?.message || 'Unable to download report.'
      );
    } finally {
      setDownloadingFormat(null);
    }
  };

  // Quietly hide the area when the backend switch is off (404)
  if (featureDisabled) {
    return null;
  }

  // Permission denied at catalogue level (403)
  if (forbiddenMessage) {
    return (
      <section
        data-testid="report-center-forbidden"
        role="alert"
        className="bg-white rounded-3xl border border-[#FCA5A5] p-6 sm:p-8 shadow-xs flex items-start space-x-3 text-xs text-[#991B1B]"
      >
        <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h2 className="font-['Outfit'] font-extrabold text-base text-[#991B1B]">
            Access Restricted
          </h2>
          <p className="font-semibold">{forbiddenMessage}</p>
        </div>
      </section>
    );
  }

  // SUB-VIEW 3: DOWNLOAD HISTORY PAGE (SUPERUSER ONLY)
  if (isHistoryView) {
    return (
      <section
        data-testid="report-download-history-page"
        className="bg-white rounded-3xl border border-[#EAE3DC] p-5 sm:p-6 shadow-xs space-y-5 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3DC] pb-4">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              data-testid="history-back-to-catalogue-btn"
              onClick={() => navigate('/admin/report-center')}
              className="p-2 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF3EC] text-[#1A2420] cursor-pointer"
              aria-label="Back to Report Catalogue"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center space-x-2">
                <History className="w-4 h-4 text-[#FA661C]" />
                <span className="text-[11px] font-black uppercase tracking-wider text-[#FA661C]">
                  Superuser Audit Log
                </span>
              </div>
              <h2 className="font-['Outfit'] font-extrabold text-lg text-[#1A2420] mt-0.5">
                Report Download History
              </h2>
            </div>
          </div>

          {isSuperuser && (
            <button
              type="button"
              data-testid="history-refresh-btn"
              disabled={historyLoading}
              onClick={() => fetchDownloadHistory(historyPage)}
              className="px-3.5 py-2 rounded-xl border border-[#EAE3DC] bg-white hover:bg-[#FFF3EC] font-bold text-[#1A2420] flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#FA661C] ${
                  historyLoading ? 'animate-spin' : ''
                }`}
              />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {historyForbidden ? (
          <div
            role="alert"
            data-testid="download-history-forbidden"
            className="p-5 rounded-2xl border border-[#FCA5A5] bg-[#FFF3F3] text-[#991B1B] font-bold flex items-center space-x-2.5"
          >
            <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0" />
            <span>{historyForbidden}</span>
          </div>
        ) : historyError ? (
          <div
            role="alert"
            data-testid="download-history-error"
            className="p-4 rounded-2xl border border-[#FCA5A5] bg-[#FFF3F3] text-[#991B1B] font-bold flex items-center justify-between gap-3"
          >
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{historyError}</span>
            </div>
            <button
              type="button"
              data-testid="history-retry-btn"
              onClick={() => fetchDownloadHistory(historyPage)}
              className="px-3.5 py-1.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : historyLoading ? (
          <div className="py-12 text-center text-[#6B6058]">
            Loading report download history…
          </div>
        ) : historyRows.length === 0 ? (
          <div
            data-testid="download-history-empty"
            className="py-12 text-center text-[#6B6058] border border-dashed border-[#EAE3DC] rounded-2xl"
          >
            No report downloads recorded yet.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-2xl border border-[#EAE3DC]">
              <table
                data-testid="download-history-table"
                className="w-full text-left border-collapse text-xs"
              >
                <thead>
                  <tr className="bg-[#FFF3EC]/60 border-b border-[#EAE3DC] text-[#6B6058] uppercase text-[10px] font-black tracking-wider">
                    <th scope="col" className="py-3 px-4">Admin</th>
                    <th scope="col" className="py-3 px-4">Report</th>
                    <th scope="col" className="py-3 px-4">Format</th>
                    <th scope="col" className="py-3 px-4">Filters</th>
                    <th scope="col" className="py-3 px-4 text-right">Row count</th>
                    <th scope="col" className="py-3 px-4">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE3DC]">
                  {historyRows.map((row) => {
                    const adminLabel =
                      row.admin_username ||
                      row.admin ||
                      (row.admin_id !== null && row.admin_id !== undefined
                        ? `Admin #${row.admin_id}`
                        : '—');
                    return (
                      <tr
                        key={row.id}
                        data-testid={`download-history-row-${row.id}`}
                        className="hover:bg-[#FFF8F2]/50"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-[#1A2420]">
                          {formatReportCell(adminLabel)}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-[#FA661C]">
                          {formatReportCell(row.report_key)}
                        </td>
                        <td className="py-3 px-4 font-mono uppercase font-bold text-[#1A2420]">
                          {formatReportCell(row.format)}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#6B6058]">
                          {formatAppliedFilters(row.filters)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-[#1A2420]">
                          {formatReportCell(row.row_count)}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-[#6B6058] whitespace-nowrap">
                          {formatReportCell(row.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#EAE3DC]">
              <span className="text-[#6B6058]">
                Page {historyPage} • {historyCount} download(s)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="history-prev-btn"
                  disabled={!historyPrev || historyLoading}
                  onClick={() => setHistoryPage((p) => (p > 1 ? p - 1 : 1))}
                  className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] font-bold disabled:opacity-40 cursor-pointer flex items-center space-x-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  data-testid="history-next-btn"
                  disabled={!historyNext || historyLoading}
                  onClick={() => setHistoryPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] font-bold disabled:opacity-40 cursor-pointer flex items-center space-x-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    );
  }

  // SUB-VIEW 2: SINGLE REPORT PAGE
  if (reportKey) {
    if (catalogueLoading) {
      return (
        <div
          data-testid="report-detail-loading"
          className="bg-white rounded-3xl border border-[#EAE3DC] p-12 text-center text-xs text-[#6B6058]"
        >
          Loading report definition…
        </div>
      );
    }

    if (catalogueError) {
      return (
        <div
          role="alert"
          data-testid="report-center-load-error"
          className="bg-white rounded-3xl border border-[#FCA5A5] bg-[#FFF3F3] p-6 text-xs text-[#991B1B] font-bold flex items-center justify-between gap-3"
        >
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{catalogueError}</span>
          </div>
          <button
            type="button"
            data-testid="report-center-retry-btn"
            onClick={fetchCatalogue}
            className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      );
    }

    if (!activeReport) {
      return (
        <section
          data-testid="report-not-found"
          className="bg-white rounded-3xl border border-[#EAE3DC] p-8 text-center space-y-3 text-xs"
        >
          <h2 className="font-['Outfit'] font-extrabold text-lg text-[#1A2420]">
            Report &ldquo;{reportKey}&rdquo; not found
          </h2>
          <p className="text-[#6B6058]">
            This report key is not in the server&apos;s report registry.
          </p>
          <button
            type="button"
            onClick={() => navigate('/admin/report-center')}
            className="px-4 py-2 rounded-xl bg-[#FA661C] hover:bg-[#E0530B] text-white font-bold cursor-pointer"
          >
            Back to Report Catalogue
          </button>
        </section>
      );
    }

    const isTaxReport =
      activeReport.category === 'Tax' || Boolean(activeReport.sensitive);
    const previewColumns = Array.isArray(previewData?.columns)
      ? previewData.columns
      : Array.isArray(activeReport.columns)
      ? activeReport.columns
      : [];
    const previewGroups =
      previewData?.column_groups ?? activeReport.column_groups ?? {};
    const groupHeaderCells = buildColumnGroupHeaderCells(
      previewColumns,
      previewGroups
    );
    const previewRows = Array.isArray(previewData?.rows) ? previewData.rows : [];
    const previewWarnings = Array.isArray(previewData?.warnings)
      ? previewData.warnings
      : [];
    const previewTotals =
      previewData?.totals && typeof previewData.totals === 'object'
        ? previewData.totals
        : null;
    const hasTotals = previewTotals && Object.keys(previewTotals).length > 0;
    const currentRowCount =
      typeof previewData?.row_count === 'number' ? previewData.row_count : 0;
    const currentPage =
      typeof previewData?.page === 'number' ? previewData.page : page;
    const currentPageSize =
      typeof previewData?.page_size === 'number'
        ? previewData.page_size
        : pageSize;
    const hasPrevPage = currentPage > 1;
    const hasNextPage = currentPage * currentPageSize < currentRowCount;

    return (
      <section
        data-testid="report-detail-page"
        className="space-y-5 text-xs"
      >
        {/* Header & Date Basis Note */}
        <div className="bg-white rounded-3xl border border-[#EAE3DC] p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAE3DC] pb-4">
            <div className="flex items-start space-x-3">
              <button
                type="button"
                data-testid="report-back-to-catalogue-btn"
                onClick={() => navigate('/admin/report-center')}
                className="p-2 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF3EC] text-[#1A2420] cursor-pointer mt-0.5"
                aria-label="Back to Report Catalogue"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-[#FFF3EC] text-[#FA661C] border border-[#FA661C]/20 font-mono font-extrabold text-[11px]">
                    {activeReport.key}
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B6058]">
                    {formatReportCell(activeReport.category)}
                  </span>
                  {isTaxReport && (
                    <span
                      data-testid="report-detail-tax-badge"
                      className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-900 border border-amber-300"
                    >
                      Supporting data, not a filed return
                    </span>
                  )}
                </div>
                <h2
                  data-testid="report-detail-title"
                  className="font-['Outfit'] font-extrabold text-xl text-[#1A2420]"
                >
                  {formatReportCell(activeReport.title)}
                </h2>
                <p
                  data-testid="report-detail-description"
                  className="text-xs text-[#6B6058] leading-relaxed"
                >
                  {formatReportCell(activeReport.description)}
                </p>
              </div>
            </div>
          </div>

          <div
            data-testid="report-date-basis"
            className="p-3.5 rounded-2xl border border-[#93C5FD] bg-[#EFF6FF] text-[#1E40AF] flex items-start space-x-2.5 font-semibold"
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold">Date basis:</span>{' '}
              <span>
                {formatReportCell(previewData?.date_basis || activeReport.date_basis)}
              </span>
            </div>
          </div>

          {/* Filter Form generated from server's declared filters */}
          <form
            onSubmit={handleFilterSubmit}
            data-testid="report-filter-form"
            noValidate
            className="space-y-4 pt-1"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {normalizedFilters.map((field) => {
                const inputId = `report-filter-${field.key}`;
                const val = filterValues[field.key] ?? '';
                const errText = fieldErrors[field.key] || '';

                return (
                  <div key={field.key} data-testid={`report-filter-field-${field.key}`}>
                    <label
                      htmlFor={inputId}
                      className="block font-bold text-[#1A2420] mb-1"
                    >
                      {field.label}
                      {field.required && (
                        <span className="text-[#DC2626] ml-0.5">*</span>
                      )}
                    </label>

                    {field.inputType === 'select' && Array.isArray(field.options) ? (
                      <select
                        id={inputId}
                        name={field.key}
                        data-testid={`report-input-${field.key}`}
                        aria-required={field.required ? 'true' : undefined}
                        aria-invalid={errText ? 'true' : undefined}
                        aria-describedby={errText ? `${inputId}-error` : undefined}
                        value={val}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setFilterValues((prev) => ({
                            ...prev,
                            [field.key]: nextVal,
                          }));
                          if (errText) {
                            setFieldErrors((prev) => ({ ...prev, [field.key]: '' }));
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-[#EAE3DC] bg-white font-semibold text-[#1A2420]"
                      >
                        {field.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={inputId}
                        name={field.key}
                        type={field.inputType === 'date' ? 'date' : 'text'}
                        data-testid={`report-input-${field.key}`}
                        aria-required={field.required ? 'true' : undefined}
                        aria-invalid={errText ? 'true' : undefined}
                        aria-describedby={errText ? `${inputId}-error` : undefined}
                        value={val}
                        placeholder={field.placeholder || ''}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setFilterValues((prev) => ({
                            ...prev,
                            [field.key]: nextVal,
                          }));
                          if (errText) {
                            setFieldErrors((prev) => ({ ...prev, [field.key]: '' }));
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-[#EAE3DC] bg-white font-mono text-[#1A2420]"
                      />
                    )}

                    {errText && (
                      <p
                        id={`${inputId}-error`}
                        role="alert"
                        data-testid={`report-field-error-${field.key}`}
                        className="mt-1 text-[11px] font-semibold text-[#DC2626]"
                      >
                        {errText}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {previewForbiddenError && (
              <div
                role="alert"
                data-testid="report-preview-forbidden"
                className="p-3.5 rounded-2xl border border-[#FCA5A5] bg-[#FFF3F3] text-[#991B1B] font-bold flex items-center space-x-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{previewForbiddenError}</span>
              </div>
            )}

            {previewGeneralError && (
              <div
                role="alert"
                data-testid="report-general-error"
                className="p-3.5 rounded-2xl border border-[#FCA5A5] bg-[#FFF3F3] text-[#991B1B] font-bold flex items-center justify-between gap-3"
              >
                <div className="flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{previewGeneralError}</span>
                </div>
                {previewRetryable && (
                  <button
                    type="button"
                    data-testid="report-preview-retry-btn"
                    onClick={() => runPreview(page, pageSize)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {downloadError && (
              <div
                role="alert"
                data-testid="report-download-error"
                className="p-3.5 rounded-2xl border border-[#FCA5A5] bg-[#FFF3F3] text-[#991B1B] font-bold flex items-center space-x-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{downloadError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAE3DC]">
              <button
                type="submit"
                data-testid="run-report-btn"
                disabled={previewLoading}
                className="px-5 py-2.5 rounded-xl bg-[#FA661C] hover:bg-[#E0530B] text-white font-bold flex items-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{previewLoading ? 'Running…' : 'Run report'}</span>
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-testid="download-csv-btn"
                  disabled={downloadingFormat !== null}
                  onClick={() => handleDownload('csv')}
                  className="px-4 py-2.5 rounded-xl border border-[#EAE3DC] bg-white hover:bg-[#FFF3EC] text-[#1A2420] font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-[#FA661C]" />
                  <span>
                    {downloadingFormat === 'csv'
                      ? 'Downloading CSV…'
                      : 'Download CSV'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="download-xlsx-btn"
                  disabled={downloadingFormat !== null}
                  onClick={() => handleDownload('xlsx')}
                  className="px-4 py-2.5 rounded-xl bg-[#1A2420] hover:bg-[#334139] text-white font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#FF811A]" />
                  <span>
                    {downloadingFormat === 'xlsx'
                      ? 'Downloading Excel…'
                      : 'Download Excel'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Warnings Panel (always visible above table, never hidden or collapsed) */}
        {previewData && previewWarnings.length > 0 && (
          <div
            data-testid="report-warnings-panel"
            role="note"
            className="p-4 rounded-3xl border border-[#F59E0B] bg-[#FFFBEB] text-[#92400E] space-y-2"
          >
            <div className="flex items-center space-x-2 font-extrabold text-sm">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>Important Report Notes &amp; Warnings</span>
            </div>
            <ul
              data-testid="report-warnings-list"
              className="list-disc pl-5 space-y-1 font-semibold"
            >
              {previewWarnings.map((warning, idx) => (
                <li key={idx}>{formatReportCell(warning)}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Preview Results Panel */}
        {previewData && (
          <div
            data-testid="report-preview-panel"
            className="bg-white rounded-3xl border border-[#EAE3DC] p-5 sm:p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE3DC] pb-3">
              <div className="flex flex-wrap items-center gap-3">
                <span
                  data-testid="report-row-count"
                  className="px-3 py-1 rounded-xl bg-[#FFF8F2] border border-[#EAE3DC] font-mono font-bold text-[#1A2420]"
                >
                  Row count: {formatReportCell(currentRowCount)}
                </span>
                <span
                  data-testid="report-generated-at"
                  className="font-mono text-[11px] text-[#6B6058]"
                >
                  Generated at: {formatReportCell(previewData.generated_at)}
                </span>
              </div>

              <div className="flex items-center space-x-2">
                <label
                  htmlFor="report-page-size"
                  className="font-bold text-[#6B6058]"
                >
                  Rows per page:
                </label>
                <select
                  id="report-page-size"
                  data-testid="report-page-size-select"
                  value={String(currentPageSize)}
                  disabled={previewLoading}
                  onChange={(e) => {
                    const nextSize = Number(e.target.value);
                    setPageSize(nextSize);
                    runPreview(1, nextSize);
                  }}
                  className="px-2.5 py-1.5 rounded-xl border border-[#EAE3DC] bg-white font-mono font-bold"
                >
                  {PAGE_SIZE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {previewRows.length === 0 ? (
              <div
                data-testid="report-empty-rows"
                className="py-12 text-center border border-dashed border-[#EAE3DC] rounded-2xl space-y-1.5"
              >
                <FileText className="w-7 h-7 text-[#FA661C] mx-auto opacity-80" />
                <p className="font-bold text-sm text-[#1A2420]">
                  No rows for this selection.
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-2xl border border-[#EAE3DC]">
                  <table
                    data-testid="report-preview-table"
                    className="w-full text-left border-collapse text-xs"
                  >
                    <thead>
                      {groupHeaderCells && (
                        <tr
                          data-testid="report-column-groups-row"
                          className="bg-[#FFF8F2] border-b border-[#EAE3DC] text-[#FA661C] text-[10px] font-black uppercase tracking-wider"
                        >
                          {groupHeaderCells.map((cell, idx) => (
                            <th
                              key={idx}
                              colSpan={cell.colSpan}
                              scope="colgroup"
                              className="py-2 px-3 border-r last:border-r-0 border-[#EAE3DC]"
                            >
                              {cell.label}
                            </th>
                          ))}
                        </tr>
                      )}
                      <tr className="bg-[#FFF3EC]/60 border-b border-[#EAE3DC] text-[#6B6058] uppercase text-[10px] font-black tracking-wider">
                        {previewColumns.map((col) => {
                          const isNumeric =
                            col.type === 'money' ||
                            col.type === 'integer' ||
                            col.type === 'rate';
                          return (
                            <th
                              key={col.key}
                              scope="col"
                              className={`py-3 px-3.5 whitespace-nowrap ${
                                isNumeric ? 'text-right' : 'text-left'
                              }`}
                            >
                              {formatReportCell(col.label)}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-[#EAE3DC]">
                      {previewRows.map((row, rowIdx) => (
                        <tr
                          key={rowIdx}
                          data-testid={`report-row-${rowIdx}`}
                          className="hover:bg-[#FFF8F2]/50"
                        >
                          {previewColumns.map((col) => {
                            const isNumeric =
                              col.type === 'money' ||
                              col.type === 'integer' ||
                              col.type === 'rate';
                            return (
                              <td
                                key={col.key}
                                className={`py-2.5 px-3.5 ${
                                  isNumeric
                                    ? 'text-right font-mono tabular-nums font-semibold text-[#1A2420] whitespace-nowrap'
                                    : col.type === 'date' || col.type === 'datetime'
                                    ? 'font-mono text-[11px] text-[#1A2420] whitespace-nowrap'
                                    : 'text-[#1A2420]'
                                }`}
                              >
                                {formatReportCell(row[col.key])}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>

                    {hasTotals && (
                      <tfoot>
                        <tr
                          data-testid="report-totals-row"
                          className="bg-[#FFF8F2] border-t-2 border-[#FA661C]/40 font-extrabold text-[#1A2420]"
                        >
                          {previewColumns.map((col, colIdx) => {
                            const isNumeric =
                              col.type === 'money' ||
                              col.type === 'integer' ||
                              col.type === 'rate';
                            const hasColTotal = Object.prototype.hasOwnProperty.call(
                              previewTotals,
                              col.key
                            );
                            return (
                              <td
                                key={col.key}
                                data-testid={`report-total-${col.key}`}
                                className={`py-3 px-3.5 whitespace-nowrap ${
                                  isNumeric
                                    ? 'text-right font-mono tabular-nums'
                                    : 'text-left'
                                }`}
                              >
                                {hasColTotal
                                  ? formatReportCell(previewTotals[col.key])
                                  : colIdx === 0
                                  ? 'Totals'
                                  : ''}
                              </td>
                            );
                          })}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                {/* Pagination Controls */}
                <div
                  data-testid="report-pagination"
                  className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EAE3DC]"
                >
                  <span className="text-[#6B6058]">
                    Page {currentPage} • Showing {previewRows.length} of{' '}
                    {currentRowCount} row(s)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="report-prev-page-btn"
                      disabled={!hasPrevPage || previewLoading}
                      onClick={() => runPreview(currentPage - 1, currentPageSize)}
                      className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] font-bold disabled:opacity-40 cursor-pointer flex items-center space-x-1"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Previous</span>
                    </button>
                    <button
                      type="button"
                      data-testid="report-next-page-btn"
                      disabled={!hasNextPage || previewLoading}
                      onClick={() => runPreview(currentPage + 1, currentPageSize)}
                      className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] font-bold disabled:opacity-40 cursor-pointer flex items-center space-x-1"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    );
  }

  // SUB-VIEW 1: REPORT CATALOGUE PAGE
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleReports = normalizedSearch
    ? reports.filter((r) =>
        String(r.title || '').toLowerCase().includes(normalizedSearch)
      )
    : reports;
  const groupedReports = groupReportsByCategory(visibleReports);

  return (
    <section
      data-testid="report-catalogue-page"
      className="space-y-6 text-xs"
    >
      {/* Catalogue Header */}
      <div className="bg-white rounded-3xl border border-[#EAE3DC] p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <FileSpreadsheet className="w-5 h-5 text-[#FA661C]" />
              <span className="text-[11px] font-black uppercase tracking-wider text-[#FA661C]">
                Admin Report Center
              </span>
            </div>
            <h2 className="font-['Outfit'] font-extrabold text-xl sm:text-2xl text-[#1A2420] mt-0.5">
              Reports Catalogue
            </h2>
            <p className="text-xs text-[#6B6058] mt-0.5">
              Choose a Sales &amp; Orders or Tax report to preview rows, review warnings and totals, and download CSV or Excel files.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isSuperuser && (
              <button
                type="button"
                data-testid="open-download-history-btn"
                onClick={() => navigate('/admin/report-center/downloads')}
                className="px-4 py-2 rounded-xl border border-[#EAE3DC] bg-white hover:bg-[#FFF3EC] text-[#1A2420] font-bold flex items-center space-x-1.5 cursor-pointer"
              >
                <History className="w-4 h-4 text-[#FA661C]" />
                <span>Download History</span>
              </button>
            )}

            <button
              type="button"
              data-testid="refresh-catalogue-btn"
              disabled={catalogueLoading}
              onClick={fetchCatalogue}
              className="px-3.5 py-2 rounded-xl border border-[#EAE3DC] bg-white hover:bg-[#FFF3EC] font-bold text-[#1A2420] flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#FA661C] ${
                  catalogueLoading ? 'animate-spin' : ''
                }`}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Client-side Title Search Box */}
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#6B6058] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Search reports by title"
            data-testid="report-catalogue-search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search reports by title..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#EAE3DC] bg-[#FFF8F2]/40 text-xs text-[#1A2420] placeholder-[#6B6058]"
          />
        </div>
      </div>

      {catalogueError && (
        <div
          role="alert"
          data-testid="report-center-load-error"
          className="p-4 rounded-2xl border border-[#FCA5A5] bg-[#FFF3F3] text-[#991B1B] font-bold flex items-center justify-between gap-3"
        >
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{catalogueError}</span>
          </div>
          <button
            type="button"
            data-testid="report-center-retry-btn"
            onClick={fetchCatalogue}
            className="px-4 py-1.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {catalogueLoading ? (
        <div
          data-testid="report-catalogue-loading"
          className="bg-white rounded-3xl border border-[#EAE3DC] p-12 text-center text-[#6B6058]"
        >
          Loading report catalogue…
        </div>
      ) : groupedReports.length === 0 ? (
        <div
          data-testid="report-catalogue-empty"
          className="bg-white rounded-3xl border border-dashed border-[#EAE3DC] p-12 text-center text-[#6B6058]"
        >
          No reports match your search.
        </div>
      ) : (
        <div className="space-y-6">
          {groupedReports.map(({ category, reports: categoryReports }) => (
            <div
              key={category}
              data-testid={`report-category-${category
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')}`}
              className="space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
                  {category}
                </h3>
                <span className="text-[11px] font-bold text-[#6B6058]">
                  {categoryReports.length} report(s)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {categoryReports.map((rep) => {
                  const isTax =
                    rep.category === 'Tax' || Boolean(rep.sensitive);
                  return (
                    <button
                      key={rep.key}
                      type="button"
                      data-testid={`report-card-${rep.key}`}
                      onClick={() =>
                        navigate(
                          `/admin/report-center/${encodeURIComponent(rep.key)}`
                        )
                      }
                      className="text-left bg-white rounded-2xl border border-[#EAE3DC] hover:border-[#FA661C] p-5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-3 cursor-pointer"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-lg bg-[#FFF3EC] text-[#FA661C] border border-[#FA661C]/20 font-mono font-extrabold text-[11px]">
                            {rep.key}
                          </span>
                          {isTax && (
                            <span
                              data-testid={`tax-badge-${rep.key}`}
                              className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-900 border border-amber-300"
                            >
                              Supporting data, not a filed return
                            </span>
                          )}
                        </div>

                        <h4 className="font-['Outfit'] font-extrabold text-sm text-[#1A2420]">
                          {formatReportCell(rep.title)}
                        </h4>

                        <p className="text-[11px] text-[#6B6058] leading-relaxed">
                          {formatReportCell(rep.description)}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-[#EAE3DC]/70 flex items-center justify-between text-[11px] font-bold text-[#FA661C]">
                        <span>Open report</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

