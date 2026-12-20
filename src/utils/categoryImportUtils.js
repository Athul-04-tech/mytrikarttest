import { sortCategoriesByName } from './categoryUtils';

/**
 * Pure display & API helpers for Admin Category Import screens.
 * Displays server counts, statuses, tree nodes, and errors verbatim without browser arithmetic.
 */

export const CATEGORY_IMPORT_COLUMNS = [
  'category_path',
  'category_slug',
  'category_active',
  'copy_attributes_from',
  'attribute_name',
  'attribute_type',
  'required',
  'is_variation',
  'options',
  'attribute_sort_order',
];

export const CATEGORY_IMPORT_NOTES = [
  'One row per attribute. Rows with the same category_path describe one category.',
  'Paths use " > " between levels (for example: Clothing > Men > T-Shirts).',
  'Options for dropdown and variation attributes go in one options cell separated by "|".',
  'Leave category_active blank or false. New categories start inactive.',
  'copy_attributes_from copies the attributes of another category into a new category only.',
  'The import only adds and never modifies, renames, moves, or deletes existing categories or attributes.',
  'Delete the example row before uploading.',
  'Save as CSV (UTF-8).',
];

export const CATEGORY_JOB_STATUS_META = {
  uploaded: {
    label: 'Uploaded',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  validated: {
    label: 'Validated',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  validation_failed: {
    label: 'Validation failed',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  importing: {
    label: 'Importing',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  completed: {
    label: 'Completed',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  completed_with_errors: {
    label: 'Completed with errors',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  failed: {
    label: 'Failed',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
  },
};

export const CATEGORY_ROW_STATE_META = {
  pending: {
    label: 'Pending',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
  },
  valid: {
    label: 'Valid',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  invalid: {
    label: 'Invalid',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  created: {
    label: 'Created',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  skipped: {
    label: 'Skipped',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  failed: {
    label: 'Failed',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const CATEGORY_NODE_STATUS_META = {
  new: {
    label: 'New',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  exists: {
    label: 'Already exists',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  conflict: {
    label: 'Conflict',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  invalid: {
    label: 'Invalid',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const CATEGORY_ATTR_STATUS_META = {
  new: {
    label: 'New',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  exists: {
    label: 'Already exists',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  conflict: {
    label: 'Conflict',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  copied: {
    label: 'Copied',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
};

export const CATEGORY_FINAL_STATUSES = [
  'completed',
  'completed_with_errors',
  'failed',
  'cancelled',
];

export const CATEGORY_CANCELLABLE_STATUSES = [
  'uploaded',
  'validated',
  'validation_failed',
];

export const CATEGORY_JOB_STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'uploaded', label: 'Uploaded' },
  { value: 'validated', label: 'Validated' },
  { value: 'validation_failed', label: 'Validation failed' },
  { value: 'importing', label: 'Importing' },
  { value: 'completed', label: 'Completed' },
  { value: 'completed_with_errors', label: 'Completed with errors' },
  { value: 'failed', label: 'Failed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function safeCategoryText(value, fallback = '—') {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  return String(value);
}

export function getCategoryJobStatusMeta(status) {
  if (!status) {
    return { label: '—', badgeClass: 'bg-gray-100 text-gray-700 border-gray-300' };
  }
  const key = String(status);
  return (
    CATEGORY_JOB_STATUS_META[key] || {
      label: key,
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
    }
  );
}

export function getCategoryRowStateMeta(state) {
  if (!state) {
    return { label: '—', badgeClass: 'bg-gray-100 text-gray-700 border-gray-300' };
  }
  const key = String(state);
  return (
    CATEGORY_ROW_STATE_META[key] || {
      label: key,
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
    }
  );
}

export function getCategoryNodeStatusMeta(status) {
  if (!status) {
    return { label: '—', badgeClass: 'bg-gray-100 text-gray-700 border-gray-300' };
  }
  const key = String(status);
  return (
    CATEGORY_NODE_STATUS_META[key] || {
      label: key,
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
    }
  );
}

export function getCategoryAttrStatusMeta(status) {
  if (!status) {
    return { label: '—', badgeClass: 'bg-gray-100 text-gray-700 border-gray-300' };
  }
  const key = String(status);
  return (
    CATEGORY_ATTR_STATUS_META[key] || {
      label: key,
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
    }
  );
}

export function isCategoryImportFinal(status) {
  return CATEGORY_FINAL_STATUSES.includes(String(status || ''));
}

export function canCancelCategoryImport(status) {
  return CATEGORY_CANCELLABLE_STATUSES.includes(String(status || ''));
}

export function canActivateCategoryImport(status) {
  return status === 'completed' || status === 'completed_with_errors';
}

export function hasCategoryErrorRows(job) {
  if (!job) return false;
  if (Number(job.failed_count) > 0) return true;
  if (Number(job.preview_summary?.invalid_rows) > 0) return true;
  if (job.status === 'validation_failed') return true;
  if (Array.isArray(job.validation_errors) && job.validation_errors.length > 0) return true;
  return false;
}

export function hasValidCategoryBranches(job) {
  if (!job) return false;
  if (!job.file_hash) return false;
  if (Number(job.total_rows) <= 0) return false;
  if (Number(job.valid_rows) <= 0) return false;
  if (Array.isArray(job.tree) && job.tree.length > 0) {
    return job.tree.some((root) => root && root.status !== 'invalid' && root.status !== 'conflict');
  }
  return true;
}

export function extractUniqueCreatedCategories(rows) {
  if (!Array.isArray(rows)) return [];
  const seen = new Set();
  const list = [];
  for (const row of rows) {
    const id = row?.created_category_id;
    if (id === null || id === undefined || id === '') continue;
    const key = String(id);
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({
      id,
      path: safeCategoryText(row.category_path, `Category #${key}`),
    });
  }
  return list;
}

export function normalizeCreatedCategoryChoices(createdCategories) {
  if (!Array.isArray(createdCategories)) return [];
  const seen = new Set();
  const list = [];
  for (const item of createdCategories) {
    const id = item?.id;
    if (id === null || id === undefined || id === '') continue;
    const key = String(id);
    if (seen.has(key)) continue;
    seen.add(key);

    let pathText = '';
    if (Array.isArray(item.path)) {
      pathText = item.path.map((seg) => seg?.name).filter(Boolean).join(' › ');
    } else if (typeof item.path === 'string') {
      pathText = item.path.trim();
    }

    list.push({
      id,
      path: pathText || `Category #${key}`,
      isActive: Boolean(item.is_active),
    });
  }
  return sortCategoriesByName(list);
}

export function getUploaderDisplay(job) {
  if (!job || typeof job !== 'object') return '—';
  if (job.uploader_name) return String(job.uploader_name);
  if (job.uploader_username) return String(job.uploader_username);
  if (job.uploader && typeof job.uploader === 'object') {
    if (job.uploader.username) return String(job.uploader.username);
    if (job.uploader.name) return String(job.uploader.name);
    if (job.uploader.email) return String(job.uploader.email);
    if (job.uploader.id !== undefined && job.uploader.id !== null) return `User #${job.uploader.id}`;
  }
  if (job.uploader_id !== undefined && job.uploader_id !== null && job.uploader_id !== '') {
    return `User #${job.uploader_id}`;
  }
  if (job.uploader !== undefined && job.uploader !== null && job.uploader !== '' && typeof job.uploader !== 'object') {
    return String(job.uploader);
  }
  return '—';
}

export function parseCategoryImportError(err, fallbackMessage = 'Request could not be completed.') {
  const fieldErrors = {};
  let general = '';
  const code = err?.data?.code ? String(err.data.code) : '';
  const data = err?.data;

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const [key, rawVal] of Object.entries(data)) {
      if (key === 'code') continue;
      let text = '';
      if (Array.isArray(rawVal)) {
        text = rawVal.filter((v) => v !== null && v !== undefined).map(String).join(' ');
      } else if (rawVal !== null && rawVal !== undefined && typeof rawVal !== 'object') {
        text = String(rawVal);
      }
      if (!text) continue;
      if (key === 'detail' || key === 'non_field_errors' || key === 'message') {
        general = general ? `${general} ${text}` : text;
      } else {
        fieldErrors[key] = text;
      }
    }
  } else if (typeof data === 'string' && data.trim()) {
    general = data.trim();
  }

  if (!general && Object.keys(fieldErrors).length === 0) {
    general = err?.message || fallbackMessage;
  }

  return { general, fieldErrors, code };
}

export function saveCategoryBlobAsFile(blob, filename, fallbackFilename = 'download.csv') {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const resolvedName = filename || fallbackFilename;
  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = resolvedName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export function hasNextCategoryPage(page, pageSize, total) {
  const p = Number(page) || 1;
  const size = Number(pageSize) || 20;
  const totalNum = Number(total) || 0;
  return p * size < totalNum;
}

export function hasPrevCategoryPage(page) {
  return (Number(page) || 1) > 1;
}

