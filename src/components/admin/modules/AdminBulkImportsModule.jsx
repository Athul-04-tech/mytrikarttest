import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileSpreadsheet,
  ArrowLeft,
  AlertCircle,
  Loader2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Info,
  Filter,
} from 'lucide-react';
import { apiRequest } from '../../../utils/api';
import { useAuth } from '../../../context/AuthContext';
import {
  ADMIN_JOB_STATUS_OPTIONS,
  getBulkJobStatusMeta,
  getBulkRowStateMeta,
  safeText,
  formatChecklistItems,
  parseBulkImportError,
  hasNextServerPage,
  hasPrevServerPage,
  getSellerDisplayFromJob,
} from '../../../utils/bulkImportUtils';

const READ_ONLY_DRAFT_NOTE =
  'Imported products are drafts. The seller must add images and submit them for review.';

export default function AdminBulkImportsModule({ jobId = '' }) {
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

  // Common state
  const [featureDisabled, setFeatureDisabled] = useState(false);
  const [forbiddenMessage, setForbiddenMessage] = useState('');

  // List state
  const [vendorFilter, setVendorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [createdAfter, setCreatedAfter] = useState('');
  const [createdBefore, setCreatedBefore] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [listError, setListError] = useState('');
  const [listLoading, setListLoading] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [total, setTotal] = useState(0);

  // Detail state
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [jobDetail, setJobDetail] = useState(null);

  const fetchJobs = useCallback(
    async ({
      nextPage = 1,
      vendor = vendorFilter,
      status = statusFilter,
      after = createdAfter,
      before = createdBefore,
    } = {}) => {
      setListLoading(true);
      setListError('');
      setFieldErrors({});
      setForbiddenMessage('');
      try {
        const params = new URLSearchParams();
        params.set('page', String(nextPage));
        if (vendor.trim()) params.set('vendor', vendor.trim());
        if (status) params.set('status', status);
        if (after.trim()) params.set('created_after', after.trim());
        if (before.trim()) params.set('created_before', before.trim());

        const data = await apiRequest(`/api/products/admin/bulk-imports/?${params.toString()}`);
        setFeatureDisabled(false);
        setJobs(Array.isArray(data?.jobs) ? data.jobs : []);
        setPage(Number(data?.page) || nextPage);
        setPageSize(Number(data?.page_size) || 100);
        setTotal(Number(data?.total) || 0);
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
          const parsed = parseBulkImportError(err, 'You do not have permission to view product imports.');
          setForbiddenMessage(parsed.general);
          return;
        }
        const parsed = parseBulkImportError(err, 'Unable to load product import jobs.');
        setFieldErrors(parsed.fieldErrors);
        setListError(parsed.general);
      } finally {
        setListLoading(false);
      }
    },
    [vendorFilter, statusFilter, createdAfter, createdBefore, handleUnauthorized]
  );

  const fetchJobDetail = useCallback(
    async (id) => {
      if (!id) return;
      setDetailLoading(true);
      setDetailError('');
      setForbiddenMessage('');
      try {
        const data = await apiRequest(`/api/products/admin/bulk-imports/${encodeURIComponent(id)}/`);
        setFeatureDisabled(false);
        setJobDetail(data);
      } catch (err) {
        if (err?.status === 401) {
          await handleUnauthorized();
          return;
        }
        if (err?.status === 403) {
          const parsed = parseBulkImportError(err, 'You do not have permission to view this import job.');
          setForbiddenMessage(parsed.general);
          return;
        }
        if (err?.status === 404) {
          try {
            await apiRequest('/api/products/admin/bulk-imports/?page=1');
            setDetailError('Import job not found.');
            setJobDetail(null);
          } catch (probeErr) {
            if (probeErr?.status === 404) {
              setFeatureDisabled(true);
            } else {
              setDetailError('Import job not found.');
              setJobDetail(null);
            }
          }
          return;
        }
        const parsed = parseBulkImportError(err, 'Unable to load import job details.');
        setDetailError(parsed.general);
      } finally {
        setDetailLoading(false);
      }
    },
    [handleUnauthorized]
  );

  useEffect(() => {
    if (jobId) {
      fetchJobDetail(jobId);
    } else {
      setJobDetail(null);
      fetchJobs({ nextPage: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  const handleFilterSubmit = async (e) => {
    e.preventDefault();
    if (listLoading) return;
    await fetchJobs({ nextPage: 1 });
  };

  const handleResetFilters = async () => {
    if (listLoading) return;
    setVendorFilter('');
    setStatusFilter('');
    setCreatedAfter('');
    setCreatedBefore('');
    setFieldErrors({});
    await fetchJobs({ nextPage: 1, vendor: '', status: '', after: '', before: '' });
  };

  // Feature off (404): hide area quietly
  if (featureDisabled) {
    return (
      <section className="bg-white p-8 rounded-3xl border border-[#EAE3DC] text-center space-y-2" data-testid="admin-bulk-imports-unavailable">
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

  // Detail View (Strictly Read-Only)
  if (jobId) {
    const statusMeta = jobDetail ? getBulkJobStatusMeta(jobDetail.status) : null;
    const detailRows = Array.isArray(jobDetail?.rows) ? jobDetail.rows : [];

    return (
      <section className="space-y-5 text-sm animate-reveal" data-testid="admin-bulk-import-detail">
        <div className="bg-white p-5 rounded-3xl border border-[#EAE3DC] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigate('/admin/product-imports')}
              className="inline-flex items-center space-x-1.5 text-xs font-bold text-[#6B6058] hover:text-[#FA661C] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Product imports</span>
            </button>
            <div className="flex items-center flex-wrap gap-2">
              <FileSpreadsheet className="w-5 h-5 text-[#FA661C]" />
              <h1 className="text-xl font-black text-[#FA661C] font-['Outfit']">
                Product Import Job #{safeText(jobId)}
              </h1>
              {statusMeta && (
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}>
                  {statusMeta.label}
                </span>
              )}
            </div>
            {jobDetail && (
              <p className="text-xs text-[#6B6058]" data-testid="admin-detail-seller-header">
                Seller: <span className="font-bold text-[#1A2420]">{getSellerDisplayFromJob(jobDetail)}</span>
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={detailLoading}
            onClick={() => fetchJobDetail(jobId)}
            className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF8F2] text-xs font-bold text-[#6B6058] inline-flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {/* Read-only note */}
        <div className="p-3.5 rounded-2xl bg-[#FFF8F2] border border-[#EAE3DC] text-xs text-[#1A2420] flex items-start space-x-2">
          <Info className="w-4 h-4 text-[#FA661C] shrink-0 mt-0.5" />
          <span>{READ_ONLY_DRAFT_NOTE}</span>
        </div>

        {detailLoading ? (
          <div className="bg-white p-10 rounded-3xl border border-[#EAE3DC] text-center space-y-2">
            <Loader2 className="w-7 h-7 animate-spin text-[#FA661C] mx-auto" />
            <p className="text-xs font-bold text-[#6B6058]">Loading import job details...</p>
          </div>
        ) : detailError ? (
          <div role="alert" className="p-4 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-2xl text-xs text-[#D7263D] font-semibold">
            {detailError}
          </div>
        ) : jobDetail ? (
          <>
            {/* Job Metadata */}
            <div className="bg-white p-5 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <p className="text-[#6B6058] font-bold">Seller</p>
                  <p className="font-semibold text-[#1A2420]">{getSellerDisplayFromJob(jobDetail)}</p>
                </div>
                <div>
                  <p className="text-[#6B6058] font-bold">Original file</p>
                  <p className="font-semibold text-[#1A2420] break-all">{safeText(jobDetail.original_filename)}</p>
                </div>
                <div>
                  <p className="text-[#6B6058] font-bold">Mode</p>
                  <p className="font-mono text-[#1A2420]">{safeText(jobDetail.mode)}</p>
                </div>
                <div>
                  <p className="text-[#6B6058] font-bold">File hash</p>
                  <p className="font-mono text-[11px] text-[#1A2420] break-all">{safeText(jobDetail.file_hash)}</p>
                </div>
                <div>
                  <p className="text-[#6B6058] font-bold">Created at</p>
                  <p className="text-[#1A2420]">{safeText(jobDetail.created_at)}</p>
                </div>
                <div>
                  <p className="text-[#6B6058] font-bold">Confirmed at</p>
                  <p className="text-[#1A2420]">{safeText(jobDetail.confirmed_at)}</p>
                </div>
                <div>
                  <p className="text-[#6B6058] font-bold">Completed at</p>
                  <p className="text-[#1A2420]">{safeText(jobDetail.completed_at)}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-[#EAE3DC]">
                <div className="p-3 rounded-2xl bg-[#FFF8F2] border border-[#EAE3DC]">
                  <p className="text-[11px] font-bold text-[#6B6058] uppercase">Total</p>
                  <p className="text-lg font-black text-[#1A2420]">{safeText(jobDetail.total_count, '0')}</p>
                </div>
                <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                  <p className="text-[11px] font-bold text-emerald-800 uppercase">Valid</p>
                  <p className="text-lg font-black text-emerald-700">{safeText(jobDetail.valid_count, '0')}</p>
                </div>
                {jobDetail.valid_groups !== null && jobDetail.valid_groups !== undefined && (
                  <div className="p-3 rounded-2xl bg-[#FFF3EC] border border-[#FA661C]/30" data-testid="admin-detail-valid-groups">
                    <p className="text-[11px] font-bold text-[#FA661C] uppercase">Valid products</p>
                    <p className="text-sm font-black text-[#1A2420] mt-1">
                      Valid products: {safeText(jobDetail.valid_groups, '0')}
                    </p>
                  </div>
                )}
                <div className="p-3 rounded-2xl bg-emerald-50/40 border border-[#EAE3DC]">
                  <p className="text-[11px] font-bold text-[#6B6058] uppercase">Created</p>
                  <p className="text-lg font-black text-[#1A2420]">{safeText(jobDetail.created_count, '0')}</p>
                </div>
                <div className="p-3 rounded-2xl bg-amber-50/50 border border-[#EAE3DC]">
                  <p className="text-[11px] font-bold text-[#6B6058] uppercase">Skipped</p>
                  <p className="text-lg font-black text-[#1A2420]">{safeText(jobDetail.skipped_count, '0')}</p>
                </div>
                <div className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200">
                  <p className="text-[11px] font-bold text-rose-800 uppercase">Failed</p>
                  <p className="text-lg font-black text-rose-700">{safeText(jobDetail.failed_count, '0')}</p>
                </div>
              </div>

              {jobDetail.failure_summary && (
                <div role="alert" className="p-3.5 rounded-2xl bg-[#FDE8EA] border border-[#D7263D]/40 text-xs text-[#D7263D] font-semibold">
                  {jobDetail.failure_summary}
                </div>
              )}
            </div>

            {/* Full Row Results */}
            <div className="bg-white p-5 rounded-3xl border border-[#EAE3DC] shadow-2xs space-y-3">
              <h2 className="font-['Outfit'] font-extrabold text-base text-[#1A2420]">
                Row results
              </h2>

              {detailRows.length === 0 ? (
                <p className="text-xs text-[#6B6058]">No rows recorded for this import job.</p>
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
                        <th className="p-3 font-bold">Created Product / Variant</th>
                        <th className="p-3 font-bold">Errors / Checklist</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE3DC]">
                      {detailRows.map((row) => {
                        const rowMeta = getBulkRowStateMeta(row.state);
                        const checklistItems = formatChecklistItems(row.checklist);
                        return (
                          <tr key={row.row_number} className="hover:bg-[#FFF8F2]/30 align-top">
                            <td className="p-3 font-mono font-bold">{safeText(row.row_number)}</td>
                            <td className="p-3 font-mono">{safeText(row.product_key)}</td>
                            <td className="p-3 font-mono">{safeText(row.sku)}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${rowMeta.badgeClass}`}>
                                {rowMeta.label}
                              </span>
                            </td>
                            <td className="p-3 font-mono text-[#6B6058]">{safeText(row.column)}</td>
                            <td className="p-3 font-mono text-[#1A2420]">
                              {row.product_id !== null && row.product_id !== undefined
                                ? `Product #${safeText(row.product_id)}${
                                    row.variant_id !== null && row.variant_id !== undefined
                                      ? ` / Variant #${safeText(row.variant_id)}`
                                      : ''
                                  }`
                                : '—'}
                            </td>
                            <td className="p-3 space-y-1">
                              {row.error_code && (
                                <p className="font-mono text-[11px] text-[#6B6058]">{row.error_code}</p>
                              )}
                              {row.error_message && (
                                <p className="text-[#D7263D] font-medium whitespace-pre-line">{row.error_message}</p>
                              )}
                              {checklistItems.length > 0 && (
                                <ul className="list-disc pl-4 text-[11px] text-[#6B6058]">
                                  {checklistItems.map((item) => (
                                    <li key={item}>{item}</li>
                                  ))}
                                </ul>
                              )}
                              {!row.error_code && !row.error_message && checklistItems.length === 0 && (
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
            </div>
          </>
        ) : null}
      </section>
    );
  }

  // List View (Strictly Read-Only)
  return (
    <section className="space-y-5 text-sm animate-reveal" data-testid="admin-bulk-imports-list">
      <div className="bg-white p-5 rounded-3xl border border-[#EAE3DC] shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-[#FA661C] font-['Outfit']">
            Product imports
          </h1>
          <p className="text-xs text-[#6B6058] mt-0.5">
            Read-only log of seller CSV product import jobs.
          </p>
        </div>
        <button
          type="button"
          disabled={listLoading}
          onClick={() => fetchJobs({ nextPage: page })}
          className="px-3.5 py-2 rounded-xl border border-[#EAE3DC] hover:bg-[#FFF8F2] text-xs font-bold text-[#6B6058] inline-flex items-center space-x-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Plain Note */}
      <div className="p-3.5 rounded-2xl bg-[#FFF8F2] border border-[#EAE3DC] text-xs text-[#1A2420] flex items-start space-x-2">
        <Info className="w-4 h-4 text-[#FA661C] shrink-0 mt-0.5" />
        <span>{READ_ONLY_DRAFT_NOTE}</span>
      </div>

      {/* Filters Form */}
      <form
        onSubmit={handleFilterSubmit}
        className="bg-white p-4 rounded-2xl border border-[#EAE3DC] shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start"
      >
        <div>
          <label htmlFor="admin-bulk-vendor" className="block text-[11px] font-bold text-[#6B6058] mb-1">
            Seller ID
          </label>
          <input
            id="admin-bulk-vendor"
            type="text"
            placeholder="e.g. 5"
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2 text-xs bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
          />
          {fieldErrors.vendor && (
            <p role="alert" className="text-[11px] text-[#D7263D] font-semibold mt-1">
              {fieldErrors.vendor}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="admin-bulk-status" className="block text-[11px] font-bold text-[#6B6058] mb-1">
            Status
          </label>
          <select
            id="admin-bulk-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2 text-xs font-semibold bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
          >
            {ADMIN_JOB_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="admin-bulk-after" className="block text-[11px] font-bold text-[#6B6058] mb-1">
            Created from (YYYY-MM-DD)
          </label>
          <input
            id="admin-bulk-after"
            type="text"
            placeholder="YYYY-MM-DD"
            value={createdAfter}
            onChange={(e) => setCreatedAfter(e.target.value)}
            className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2 text-xs bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
          />
          {fieldErrors.created_after && (
            <p role="alert" className="text-[11px] text-[#D7263D] font-semibold mt-1">
              {fieldErrors.created_after}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="admin-bulk-before" className="block text-[11px] font-bold text-[#6B6058] mb-1">
            Created to (YYYY-MM-DD)
          </label>
          <input
            id="admin-bulk-before"
            type="text"
            placeholder="YYYY-MM-DD"
            value={createdBefore}
            onChange={(e) => setCreatedBefore(e.target.value)}
            className="w-full border border-[#EAE3DC] rounded-xl px-3 py-2 text-xs bg-[#FFF8F2]/30 focus:outline-none focus:border-[#FA661C]"
          />
          {fieldErrors.created_before && (
            <p role="alert" className="text-[11px] text-[#D7263D] font-semibold mt-1">
              {fieldErrors.created_before}
            </p>
          )}
        </div>

        <div className="flex items-center space-x-2 sm:pt-5">
          <button
            type="submit"
            disabled={listLoading}
            className="flex-1 px-3 py-2 bg-[#FA661C] hover:bg-[#E0530B] disabled:opacity-50 text-white rounded-xl text-xs font-extrabold inline-flex items-center justify-center space-x-1.5 cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filter</span>
          </button>
          <button
            type="button"
            disabled={listLoading}
            onClick={handleResetFilters}
            className="px-3 py-2 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
          >
            Reset
          </button>
        </div>
      </form>

      {listError && (
        <div role="alert" className="p-4 bg-[#FDE8EA] border border-[#D7263D]/40 rounded-2xl text-xs text-[#D7263D] font-semibold flex items-start space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{listError}</span>
        </div>
      )}

      {/* Jobs Table */}
      {listLoading ? (
        <div className="bg-white p-10 rounded-3xl border border-[#EAE3DC] text-center space-y-2">
          <Loader2 className="w-7 h-7 animate-spin text-[#FA661C] mx-auto" />
          <p className="text-xs font-bold text-[#6B6058]">Loading product import jobs...</p>
        </div>
      ) : jobs.length === 0 ? (
        <div className="bg-white p-10 rounded-3xl border border-[#EAE3DC] text-center text-xs text-[#6B6058]">
          No import jobs found for the selected filters.
        </div>
      ) : (
        <div className="bg-white border border-[#EAE3DC] rounded-3xl shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FFF8F2] text-[#FA661C] border-b border-[#EAE3DC]">
                  <th className="p-3.5 font-bold">Job ID</th>
                  <th className="p-3.5 font-bold">Seller</th>
                  <th className="p-3.5 font-bold">File</th>
                  <th className="p-3.5 font-bold">Status</th>
                  <th className="p-3.5 font-bold">Total</th>
                  <th className="p-3.5 font-bold">Valid</th>
                  <th className="p-3.5 font-bold">Valid products</th>
                  <th className="p-3.5 font-bold">Created</th>
                  <th className="p-3.5 font-bold">Skipped</th>
                  <th className="p-3.5 font-bold">Failed</th>
                  <th className="p-3.5 font-bold">Created at</th>
                  <th className="p-3.5 font-bold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE3DC]">
                {jobs.map((job) => {
                  const statusMeta = getBulkJobStatusMeta(job.status);
                  return (
                    <tr key={job.job_id} className="hover:bg-[#FFF8F2]/30">
                      <td className="p-3.5 font-mono font-bold text-[#1A2420]">#{safeText(job.job_id)}</td>
                      <td className="p-3.5 text-[#1A2420]">{getSellerDisplayFromJob(job)}</td>
                      <td className="p-3.5 text-[#1A2420]">{safeText(job.original_filename)}</td>
                      <td className="p-3.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.badgeClass}`}>
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="p-3.5">{safeText(job.total_count, '0')}</td>
                      <td className="p-3.5">{safeText(job.valid_count, '0')}</td>
                      <td className="p-3.5">{safeText(job.valid_groups, '—')}</td>
                      <td className="p-3.5">{safeText(job.created_count, '0')}</td>
                      <td className="p-3.5">{safeText(job.skipped_count, '0')}</td>
                      <td className="p-3.5">{safeText(job.failed_count, '0')}</td>
                      <td className="p-3.5 text-[#6B6058]">{safeText(job.created_at)}</td>
                      <td className="p-3.5">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/product-imports/${job.job_id}`)}
                          className="px-3 py-1.5 bg-[#FFF3EC] hover:bg-[#FF811A]/20 text-[#FA661C] border border-[#FF811A]/40 rounded-xl text-xs font-extrabold cursor-pointer"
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

          <div className="p-4 border-t border-[#EAE3DC] flex items-center justify-between text-xs text-[#6B6058]">
            <span>
              Page {safeText(page, '1')} · Total jobs: {safeText(total, '0')}
            </span>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                disabled={!hasPrevServerPage(page) || listLoading}
                onClick={() => fetchJobs({ nextPage: page - 1 })}
                className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={!hasNextServerPage(page, pageSize, total) || listLoading}
                onClick={() => fetchJobs({ nextPage: page + 1 })}
                className="px-3 py-1.5 rounded-xl border border-[#EAE3DC] font-bold text-[#1A2420] disabled:opacity-40 inline-flex items-center space-x-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

