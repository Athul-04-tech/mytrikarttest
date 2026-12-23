import { sortCategoriesByName } from './categoryUtils';

/**
 * Pure display & API helpers for Seller and Admin Bulk Product Upload screens.
 * Displays server counts and strings verbatim without browser arithmetic.
 */

export const BULK_TEMPLATE_NOTES = [
  'One row per variant. Rows with the same product_key are one product.',
  'Keep the first row as the header.',
  'Save as CSV (UTF-8).',
  'Do not leave an example row.',
  'Excel can remove leading zeros from codes such as HSN and SKU; format those columns as Text.',
  'Images are added after import.',
  'Optional column additional_category_paths: up to 3 extra categories, full paths separated by |. Existing products (already uploaded SKUs) are skipped; change extras on the product screen.',
];

export const BULK_IMPORT_STATUS_META = {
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

export const BULK_IMPORT_ROW_STATE_META = {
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

export const FINAL_BULK_IMPORT_STATUSES = [
  'completed',
  'completed_with_errors',
  'failed',
  'cancelled',
];

export const CANCELLABLE_BULK_IMPORT_STATUSES = [
  'uploaded',
  'validated',
  'validation_failed',
];

export const ADMIN_JOB_STATUS_OPTIONS = [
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

export function getBulkJobStatusMeta(status) {
  if (!status) {
    return { label: '—', badgeClass: 'bg-gray-100 text-gray-700 border-gray-300' };
  }
  const key = String(status);
  return (
    BULK_IMPORT_STATUS_META[key] || {
      label: key,
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
    }
  );
}

export function getBulkRowStateMeta(state) {
  if (!state) {
    return { label: '—', badgeClass: 'bg-gray-100 text-gray-700 border-gray-300' };
  }
  const key = String(state);
  return (
    BULK_IMPORT_ROW_STATE_META[key] || {
      label: key,
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-300',
    }
  );
}

export function isBulkImportFinalStatus(status) {
  return FINAL_BULK_IMPORT_STATUSES.includes(String(status || ''));
}

export function canCancelBulkImport(status) {
  return CANCELLABLE_BULK_IMPORT_STATUSES.includes(String(status || ''));
}

export function safeText(value, fallback = '—') {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  return String(value);
}

export function hasErrorFileRows(job) {
  if (!job || job.failed_count === null || job.failed_count === undefined) {
    return false;
  }
  return Number(job.failed_count) > 0;
}

export function hasValidGroups(job) {
  if (!job || job.valid_groups === null || job.valid_groups === undefined) {
    return false;
  }
  return Number(job.valid_groups) > 0;
}

export function formatChecklistItems(checklist) {
  if (!checklist || typeof checklist !== 'object') {
    return [];
  }
  const items = [];
  if (checklist.needs_image === true) {
    items.push('Add at least one image');
  }
  if (checklist.needs_brand_authorization === true) {
    items.push('Upload the brand authorization document');
  }
  const reqAttrs = checklist.needs_required_attributes;
  if (reqAttrs === true) {
    items.push('Fill the required details');
  } else if (Array.isArray(reqAttrs) && reqAttrs.length > 0) {
    const names = reqAttrs.filter((entry) => entry !== null && entry !== undefined && String(entry).trim() !== '');
    if (names.length > 0) {
      items.push(`Fill the required details (${names.join(', ')})`);
    } else {
      items.push('Fill the required details');
    }
  }
  return items;
}

export function flattenCategoriesForPicker(tree, parentPath = '') {
  if (!Array.isArray(tree)) return [];
  const list = [];
  for (const node of sortCategoriesByName(tree)) {
    if (!node || node.id === null || node.id === undefined) continue;
    const nodeName = safeText(node.name, `Category #${node.id}`);
    const label = parentPath ? `${parentPath} › ${nodeName}` : nodeName;
    list.push({
      id: node.id,
      name: nodeName,
      label,
      hasChildren: Boolean(node.has_children || (Array.isArray(node.children) && node.children.length > 0)),
    });
    if (Array.isArray(node.children) && node.children.length > 0) {
      const descendants = flattenCategoriesForPicker(node.children, label);
      for (const child of descendants) {
        list.push(child);
      }
    }
  }
  return list;
}

export function parseBulkImportError(err, fallbackMessage = 'Request could not be completed.') {
  const fieldErrors = {};
  let general = '';
  const data = err?.data;

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const [key, rawVal] of Object.entries(data)) {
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

  return { general, fieldErrors };
}

export function saveBlobAsFile(blob, filename, fallbackFilename = 'download.csv') {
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

export function hasNextServerPage(page, pageSize, total) {
  const p = Number(page) || 1;
  const size = Number(pageSize) || 100;
  const totalNum = Number(total) || 0;
  return p * size < totalNum;
}

export function hasPrevServerPage(page) {
  return (Number(page) || 1) > 1;
}

export function getSellerDisplayFromJob(job) {
  if (!job || typeof job !== 'object') return '—';
  const name = job.vendor_name || job.store_name || job.seller_name || (job.vendor && typeof job.vendor === 'object' ? (job.vendor.business_name || job.vendor.store_name || job.vendor.name) : '');
  const id =
    job.vendor_id !== undefined && job.vendor_id !== null && job.vendor_id !== ''
      ? job.vendor_id
      : job.vendor && typeof job.vendor === 'object' && job.vendor.id !== undefined && job.vendor.id !== null
      ? job.vendor.id
      : null;

  if (name && id !== null) {
    return `${String(name)} (#${String(id)})`;
  }
  if (name) {
    return String(name);
  }
  if (id !== null) {
    return `Seller #${String(id)}`;
  }
  if (job.vendor !== undefined && job.vendor !== null && job.vendor !== '' && typeof job.vendor !== 'object') {
    return String(job.vendor);
  }
  return '—';
}

