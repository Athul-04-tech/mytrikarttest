/**
 * Shared helpers for Admin Report Center screens.
 * Strictly display-only: never performs money, rate, total, or date calculations.
 */

export const REPORT_FILTER_DEFINITIONS = {
  date_from: {
    key: 'date_from',
    label: 'Date from',
    inputType: 'date',
    required: true,
    placeholder: 'YYYY-MM-DD',
  },
  date_to: {
    key: 'date_to',
    label: 'Date to',
    inputType: 'date',
    required: true,
    placeholder: 'YYYY-MM-DD',
  },
  group_by: {
    key: 'group_by',
    label: 'Group by',
    inputType: 'select',
    required: false,
    defaultValue: 'day',
    options: [
      { value: 'day', label: 'Day' },
      { value: 'week', label: 'Week' },
      { value: 'month', label: 'Month' },
    ],
  },
  mode: {
    key: 'mode',
    label: 'Mode',
    inputType: 'select',
    required: false,
    defaultValue: 'summary',
    options: [
      { value: 'summary', label: 'Summary' },
      { value: 'detail', label: 'Detail' },
    ],
  },
  seller: {
    key: 'seller',
    label: 'Seller ID',
    inputType: 'text',
    required: false,
    placeholder: 'Positive vendor ID',
  },
  state: {
    key: 'state',
    label: 'State',
    inputType: 'text',
    required: false,
    placeholder: 'e.g. Karnataka',
  },
  hsn: {
    key: 'hsn',
    label: 'HSN',
    inputType: 'text',
    required: false,
    placeholder: 'e.g. 8471',
  },
  rate: {
    key: 'rate',
    label: 'Tax rate',
    inputType: 'text',
    required: false,
    placeholder: 'e.g. 18.00',
  },
  financial_year: {
    key: 'financial_year',
    label: 'Financial year',
    inputType: 'text',
    required: false,
    placeholder: 'e.g. 2025-26',
  },
};

export function normalizeReportFilter(filterDef) {
  if (typeof filterDef === 'string') {
    const known = REPORT_FILTER_DEFINITIONS[filterDef];
    if (known) return { ...known };
    return {
      key: filterDef,
      label: filterDef.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
      inputType: 'text',
      required: false,
      placeholder: '',
    };
  }
  if (filterDef && typeof filterDef === 'object') {
    const key = filterDef.key || filterDef.name || '';
    const known = REPORT_FILTER_DEFINITIONS[key] || {};
    const rawOptions = Array.isArray(filterDef.options)
      ? filterDef.options.map((opt) =>
          typeof opt === 'string'
            ? { value: opt, label: opt }
            : { value: String(opt.value ?? ''), label: String(opt.label ?? opt.value ?? '') }
        )
      : known.options;
    return {
      key,
      label: filterDef.label || known.label || key.replace(/_/g, ' '),
      inputType: filterDef.type || (rawOptions ? 'select' : known.inputType || 'text'),
      required:
        filterDef.required !== undefined
          ? Boolean(filterDef.required)
          : Boolean(known.required),
      defaultValue: filterDef.default ?? known.defaultValue ?? '',
      options: rawOptions,
      placeholder: filterDef.placeholder ?? known.placeholder ?? '',
    };
  }
  return null;
}

export function buildInitialFilterValues(declaredFilters = []) {
  const initial = {};
  (declaredFilters || []).forEach((item) => {
    const def = normalizeReportFilter(item);
    if (!def || !def.key) return;
    initial[def.key] = def.defaultValue !== undefined ? String(def.defaultValue) : '';
  });
  return initial;
}

export function buildReportQueryParams(declaredFilters = [], filterValues = {}, extra = {}) {
  const params = new URLSearchParams();
  (declaredFilters || []).forEach((item) => {
    const def = normalizeReportFilter(item);
    if (!def || !def.key) return;
    const raw = filterValues[def.key];
    const trimmed = raw !== null && raw !== undefined ? String(raw).trim() : '';
    if (def.required || trimmed !== '') {
      params.set(def.key, trimmed);
    }
  });
  Object.entries(extra || {}).forEach(([k, v]) => {
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      params.set(k, String(v));
    }
  });
  return params;
}

function flattenErrorMessage(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    return val.map((item) => flattenErrorMessage(item)).filter(Boolean).join(' ');
  }
  if (typeof val === 'object') {
    return Object.values(val).map((v) => flattenErrorMessage(v)).filter(Boolean).join(' ');
  }
  return String(val);
}

export function parseReportCenterError(err, knownFields = []) {
  const fieldErrors = {};
  const generalMessages = [];
  const data = err?.data;

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const source =
      data.detail && typeof data.detail === 'object' && !Array.isArray(data.detail)
        ? data.detail
        : data;

    Object.entries(source).forEach(([key, val]) => {
      const text = flattenErrorMessage(val);
      if (!text) return;
      if (key === 'detail' || key === 'non_field_errors' || key === '__all__' || key === 'message') {
        generalMessages.push(text);
      } else if (knownFields.includes(key)) {
        fieldErrors[key] = text;
      } else {
        fieldErrors[key] = text;
        generalMessages.push(text);
      }
    });
  } else if (typeof data === 'string' && data.trim()) {
    generalMessages.push(data.trim());
  }

  if (generalMessages.length === 0 && Object.keys(fieldErrors).length === 0) {
    generalMessages.push(err?.message || 'Request failed. Please try again.');
  }

  return {
    fieldErrors,
    generalError: generalMessages.join(' '),
  };
}

/**
 * Formats any report cell value verbatim as sent by the server without
 * reformatting money strings, rates, totals, or dates, and never returning
 * "undefined" or "null".
 */
export function formatReportCell(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => (item === null || item === undefined ? '' : String(item)))
      .filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : '—';
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== null && v !== undefined && String(v) !== '')
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`);
    return entries.length > 0 ? entries.join(', ') : '—';
  }
  return String(value);
}

export function formatAppliedFilters(filtersObj) {
  if (!filtersObj || typeof filtersObj !== 'object') return '—';
  const parts = Object.entries(filtersObj)
    .map(([key, val]) => {
      const displayVal = Array.isArray(val)
        ? val.filter((x) => x !== null && x !== undefined && String(x) !== '').join(', ')
        : val !== null && val !== undefined
        ? String(val)
        : '';
      if (!displayVal) return '';
      return `${key}: ${displayVal}`;
    })
    .filter(Boolean);
  return parts.length > 0 ? parts.join(' • ') : '—';
}

export function groupReportsByCategory(reports = []) {
  const categoryOrder = ['Sales and orders', 'Tax'];
  const groupsMap = new Map();

  (reports || []).forEach((report) => {
    const cat = report?.category ? String(report.category) : 'Other';
    if (!groupsMap.has(cat)) {
      groupsMap.set(cat, []);
    }
    groupsMap.get(cat).push(report);
  });

  const orderedCategories = [
    ...categoryOrder.filter((c) => groupsMap.has(c)),
    ...Array.from(groupsMap.keys()).filter((c) => !categoryOrder.includes(c)),
  ];

  return orderedCategories.map((category) => ({
    category,
    reports: groupsMap.get(category) || [],
  }));
}

export function buildColumnGroupHeaderCells(columns = [], columnGroups = {}) {
  if (!columnGroups || typeof columnGroups !== 'object' || Object.keys(columnGroups).length === 0) {
    return null;
  }

  const colToGroup = {};
  Object.entries(columnGroups).forEach(([groupLabel, memberCols]) => {
    if (Array.isArray(memberCols)) {
      memberCols.forEach((colKey) => {
        colToGroup[colKey] = groupLabel;
      });
    }
  });

  const headerCells = [];
  (columns || []).forEach((col) => {
    const grp = colToGroup[col.key] || '';
    const last = headerCells[headerCells.length - 1];
    if (last && last.label === grp) {
      last.colSpan += 1;
    } else {
      headerCells.push({ label: grp, colSpan: 1 });
    }
  });
  return headerCells;
}

