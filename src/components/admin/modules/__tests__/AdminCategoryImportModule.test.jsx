import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import AdminCategoryImportModule from '../AdminCategoryImportModule';
import AdminSidebar from '../../AdminSidebar';
import ProtectedRoute from '../../../routing/ProtectedRoute';
import { getAllowedRolesForRoute } from '../../../../utils/authRouting';
import { CATEGORY_IMPORT_COLUMNS, CATEGORY_IMPORT_NOTES } from '../../../../utils/categoryImportUtils';
import { ApiError, apiRequest, fetchProtectedFileWithMeta } from '../../../../utils/api';

vi.mock('../../../../utils/api', () => {
  class MockApiError extends Error {
    constructor(message, status, data) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.data = data;
    }
  }
  return {
    ApiError: MockApiError,
    apiRequest: vi.fn(),
    fetchProtectedFileWithMeta: vi.fn(),
    default: { apiRequest: vi.fn(), ApiError: MockApiError },
  };
});

const mockAuthState = {
  isLoggedIn: true,
  isResolving: false,
  currentUser: { id: 1, role: 'admin', name: 'Staff Admin', is_staff: true, is_superuser: false },
  logout: vi.fn(),
};

vi.mock('../../../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../../../context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
}));

const EMPTY_HISTORY = { page: 1, page_size: 20, total: 0, jobs: [] };

const SAMPLE_NESTED_TREE = [
  {
    name: 'Clothing',
    path: 'Clothing',
    status: 'exists',
    attributes: [{ name: 'Brand', status: 'exists' }],
    children: [
      {
        name: 'Men',
        path: 'Clothing > Men',
        status: 'new',
        attributes: [{ name: 'Care', status: 'copied', type: 'text', required: false, is_variation: false, options: [] }],
        children: [
          {
            name: 'T-Shirts',
            path: 'Clothing > Men > T-Shirts',
            status: 'new',
            attributes: [
              { name: 'Size', status: 'new', type: 'dropdown', required: true, is_variation: true, options: ['S', 'M', 'L'] },
            ],
            children: [
              {
                name: 'Crew Neck',
                path: 'Clothing > Men > T-Shirts > Crew Neck',
                status: 'new',
                attributes: [],
                children: [],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    name: 'Accessories',
    path: 'Accessories',
    status: 'conflict',
    attributes: [{ name: 'Material', status: 'conflict' }],
    children: [],
  },
  {
    name: 'BrokenRoot',
    path: 'BrokenRoot',
    status: 'invalid',
    attributes: [],
    children: [],
  },
];

function makeCategoryJob(overrides = {}) {
  return {
    id: 31,
    status: 'validated',
    mode: 'create_only',
    file_hash: 'cat-hash-xyz',
    original_filename: 'categories.csv',
    total_rows: 3,
    valid_rows: 3,
    categories_to_create: 2,
    categories_created: 0,
    attributes_to_create: 1,
    attributes_created: 0,
    options_created: 0,
    skipped_count: 0,
    failed_count: 0,
    failure_summary: '',
    validation_errors: [],
    preview_summary: {
      total_rows: 3,
      valid_rows: 3,
      categories_to_create: 2,
      attributes_to_create: 1,
      invalid_rows: 0,
      skipped_rows: 0,
    },
    tree: SAMPLE_NESTED_TREE.slice(0, 1),
    created_at: '2026-12-16T09:00:00Z',
    confirmed_at: null,
    completed_at: null,
    rows: [
      {
        row_number: 2,
        category_path: 'Clothing > Men > T-Shirts',
        attribute_name: 'Size',
        state: 'valid',
        error_code: '',
        error_message: '',
        column: '',
        validation_errors: [],
        created_category_id: null,
        created_attribute_id: null,
      },
    ],
    ...overrides,
  };
}

describe('Admin Category Import Screens', () => {
  let createObjectURLSpy;
  let revokeObjectURLSpy;
  let anchorClickSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.isLoggedIn = true;
    mockAuthState.isResolving = false;
    mockAuthState.currentUser = { id: 1, role: 'admin', name: 'Staff Admin', is_staff: true, is_superuser: false };

    createObjectURLSpy = vi.fn(() => 'blob:mock-cat-url');
    revokeObjectURLSpy = vi.fn();
    global.URL.createObjectURL = createObjectURLSpy;
    global.URL.revokeObjectURL = revokeObjectURLSpy;
    anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    anchorClickSpy?.mockRestore();
  });

  describe('1. Sidebar visibility (shown when 200, hidden quietly on 404 and 403)', () => {
    it('shows Category import in AdminSidebar on 200 and hides quietly on 404 or 403', async () => {
      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/admin/category-imports/?page=1') {
          return Promise.resolve(EMPTY_HISTORY);
        }
        return Promise.reject(new ApiError('Not found', 404));
      });

      const { unmount } = render(
        <MemoryRouter initialEntries={['/admin']}>
          <AdminSidebar searchQuery="" setSearchQuery={vi.fn()} isMobileOpen={false} onCloseMobile={vi.fn()} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('admin-nav-category-import')).toBeInTheDocument();
      });
      expect(screen.getByText('Category import')).toBeInTheDocument();
      unmount();

      // 404 -> hidden
      apiRequest.mockRejectedValue(new ApiError('Not found', 404));
      const r2 = render(
        <MemoryRouter initialEntries={['/admin']}>
          <AdminSidebar searchQuery="" setSearchQuery={vi.fn()} isMobileOpen={false} onCloseMobile={vi.fn()} />
        </MemoryRouter>
      );
      await waitFor(() => {
        expect(apiRequest).toHaveBeenCalledWith('/api/products/admin/category-imports/?page=1');
      });
      expect(screen.queryByTestId('admin-nav-category-import')).not.toBeInTheDocument();
      r2.unmount();

      // 403 -> hidden
      apiRequest.mockRejectedValue(new ApiError('Forbidden', 403));
      render(
        <MemoryRouter initialEntries={['/admin']}>
          <AdminSidebar searchQuery="" setSearchQuery={vi.fn()} isMobileOpen={false} onCloseMobile={vi.fn()} />
        </MemoryRouter>
      );
      await waitFor(() => {
        expect(apiRequest).toHaveBeenCalledWith('/api/products/admin/category-imports/?page=1');
      });
      expect(screen.queryByTestId('admin-nav-category-import')).not.toBeInTheDocument();
    });

    it('hides module quietly on 404', async () => {
      apiRequest.mockRejectedValueOnce(new ApiError('Not found', 404, { detail: 'Not found.' }));

      render(
        <MemoryRouter>
          <AdminCategoryImportModule />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('category-import-unavailable')).toBeInTheDocument();
      });
      expect(screen.getByText('This feature is not turned on yet.')).toBeInTheDocument();
    });
  });

  describe('2. Step 1: How-to panel, column chips, and authenticated downloads', () => {
    it('renders all plain notes, column chips in order, and downloads template & export tree with server filenames and double-click protection', async () => {
      let resolveTemplate;
      const templatePromise = new Promise((res) => {
        resolveTemplate = res;
      });

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        return Promise.resolve({});
      });
      fetchProtectedFileWithMeta.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/admin/category-imports/template/') return templatePromise;
        if (endpoint === '/api/products/admin/category-imports/export/') {
          return Promise.resolve({
            blob: new Blob(['category_path\nElectronics\n'], { type: 'text/csv' }),
            filename: 'category-tree-export.csv',
            contentType: 'text/csv; charset=utf-8',
          });
        }
        return Promise.reject(new ApiError('Not found', 404));
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('category-column-chips')).toBeInTheDocument();
      });

      for (const note of CATEGORY_IMPORT_NOTES) {
        expect(screen.getByText(note)).toBeInTheDocument();
      }
      const chipContainer = screen.getByTestId('category-column-chips');
      const chips = Array.from(chipContainer.children).map((el) => el.textContent);
      expect(chips).toEqual(CATEGORY_IMPORT_COLUMNS);

      // Click Download template twice while in flight (double-click protection)
      const tplBtn = screen.getByRole('button', { name: /Download template/i });
      fireEvent.click(tplBtn);
      expect(tplBtn).toBeDisabled();
      fireEvent.click(tplBtn);
      expect(fetchProtectedFileWithMeta).toHaveBeenCalledTimes(1);
      expect(fetchProtectedFileWithMeta).toHaveBeenCalledWith('/api/products/admin/category-imports/template/');

      await act(async () => {
        resolveTemplate({
          blob: new Blob(['category_path\n'], { type: 'text/csv' }),
          filename: 'category-import-template.csv',
          contentType: 'text/csv; charset=utf-8',
        });
      });

      // Download current category tree
      fireEvent.click(screen.getByRole('button', { name: /Download current category tree/i }));
      await waitFor(() => {
        expect(fetchProtectedFileWithMeta).toHaveBeenCalledWith('/api/products/admin/category-imports/export/');
      });
      expect(createObjectURLSpy).toHaveBeenCalledTimes(2);
      expect(anchorClickSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('3. Step 2 Upload errors: 400, 409 duplicate_file with allow_reupload resend, and 429', () => {
    it('shows 400 and 429 errors, and offers Upload anyway with allow_reupload=true on 409 duplicate_file', async () => {
      let postAttempt = 0;
      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/' && opts?.method === 'POST') {
          postAttempt += 1;
          if (postAttempt === 1) {
            return Promise.reject(
              new ApiError('Conflict', 409, {
                detail: 'This file was already uploaded. Set allow_reupload to true to preview it again.',
                code: 'duplicate_file',
              })
            );
          }
          if (postAttempt === 2) {
            expect(opts.body.get('allow_reupload')).toBe('true');
            return Promise.resolve(makeCategoryJob({ id: 44 }));
          }
        }
        return Promise.resolve({});
      });

      const { unmount } = render(
        <MemoryRouter>
          <AdminCategoryImportModule />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/Category CSV file/i)).toBeInTheDocument();
      });

      const csvFile = new File(['category_path\nClothing'], 'cats.csv', { type: 'text/csv' });
      fireEvent.change(screen.getByLabelText(/Category CSV file/i), { target: { files: [csvFile] } });
      fireEvent.click(screen.getByRole('button', { name: /Upload and check/i }));

      await waitFor(() => {
        expect(
          screen.getByText('This file was already uploaded. Set allow_reupload to true to preview it again.')
        ).toBeInTheDocument();
      });

      // Click Upload anyway -> resends with allow_reupload=true and loads job preview
      fireEvent.click(screen.getByRole('button', { name: 'Upload anyway' }));
      await waitFor(() => {
        expect(screen.getByText('Category Import Job #44')).toBeInTheDocument();
      });
      unmount();

      // Test 400 and 429 upload errors
      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/' && opts?.method === 'POST') {
          return Promise.reject(new ApiError('Too many requests', 429, { detail: 'Request was throttled. Expected available in 60 seconds.' }));
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule />
        </MemoryRouter>
      );
      await waitFor(() => {
        expect(screen.getByLabelText(/Category CSV file/i)).toBeInTheDocument();
      });
      fireEvent.change(screen.getByLabelText(/Category CSV file/i), { target: { files: [csvFile] } });
      fireEvent.click(screen.getByRole('button', { name: /Upload and check/i }));
      await waitFor(() => {
        expect(screen.getByText('Request was throttled. Expected available in 60 seconds.')).toBeInTheDocument();
      });
    });

    it('renders 400 field/detail error when upload fails', async () => {
      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/' && opts?.method === 'POST') {
          return Promise.reject(new ApiError('Bad request', 400, { detail: 'The file could not be previewed.' }));
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule />
        </MemoryRouter>
      );
      await waitFor(() => {
        expect(screen.getByLabelText(/Category CSV file/i)).toBeInTheDocument();
      });
      const csvFile = new File(['x'], 'bad.csv', { type: 'text/csv' });
      fireEvent.change(screen.getByLabelText(/Category CSV file/i), { target: { files: [csvFile] } });
      fireEvent.click(screen.getByRole('button', { name: /Upload and check/i }));

      await waitFor(() => {
        expect(screen.getByText('The file could not be previewed.')).toBeInTheDocument();
      });
    });
  });

  describe('4. Tree preview (all node/attribute statuses, lazy deep tree, Expand/Collapse all) & Rows table', () => {
    it('renders nested tree with all 4 node statuses and 4 attribute statuses, lazy-expands depth >= 2, supports Expand/Collapse all, and filters/paginates rows', async () => {
      const deepTreeJob = makeCategoryJob({
        id: 32,
        tree: SAMPLE_NESTED_TREE,
      });

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/32/') return Promise.resolve(deepTreeJob);
        if (endpoint === '/api/products/admin/category-imports/32/rows/?page=1&page_size=100') {
          return Promise.resolve({
            page: 1,
            page_size: 100,
            total: 150,
            rows: [
              {
                row_number: 2,
                category_path: 'Clothing > Men > T-Shirts',
                attribute_name: 'Size',
                state: 'valid',
                error_code: '',
                error_message: '',
                column: '',
                validation_errors: [],
                created_category_id: null,
                created_attribute_id: null,
              },
            ],
          });
        }
        if (endpoint === '/api/products/admin/category-imports/32/rows/?page=1&page_size=100&state=valid') {
          return Promise.resolve({ page: 1, page_size: 100, total: 150, rows: [] });
        }
        if (endpoint === '/api/products/admin/category-imports/32/rows/?page=2&page_size=100') {
          return Promise.resolve({
            page: 2,
            page_size: 100,
            total: 150,
            rows: [
              {
                row_number: 105,
                category_path: 'Accessories > Belts',
                attribute_name: 'Material',
                state: 'invalid',
                error_code: 'options_required',
                error_message: 'Dropdown and variation attributes require at least one option.',
                column: 'options',
                validation_errors: [],
                created_category_id: null,
                created_attribute_id: null,
              },
            ],
          });
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule jobId="32" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('category-tree-preview')).toBeInTheDocument();
      });

      const treePreview = screen.getByTestId('category-tree-preview');
      // Depth 0, 1, 2 nodes visible initially (depth 0 & 1 expanded); Depth 3 ("Crew Neck") collapsed until expanded
      expect(within(treePreview).getByText('Clothing')).toBeInTheDocument();
      expect(within(treePreview).getByText('Men')).toBeInTheDocument();
      expect(within(treePreview).getByText('T-Shirts')).toBeInTheDocument();
      expect(within(treePreview).queryByText('Crew Neck')).not.toBeInTheDocument();

      // All 4 node statuses represented (including Conflict & Invalid at root; New & Already exists)
      expect(within(treePreview).getAllByText('Already exists').length).toBeGreaterThan(0);
      expect(within(treePreview).getAllByText('New').length).toBeGreaterThan(0);
      expect(within(treePreview).getAllByText('Conflict').length).toBeGreaterThan(0);
      expect(within(treePreview).getByText('Invalid')).toBeInTheDocument();
      expect(within(treePreview).getByText('Copied')).toBeInTheDocument();

      // Single-node lazy expand reveals depth 3 ("Crew Neck")
      fireEvent.click(within(treePreview).getByRole('button', { name: 'Expand T-Shirts' }));
      expect(within(treePreview).getByText('Crew Neck')).toBeInTheDocument();

      // Collapse all hides depth >= 1
      fireEvent.click(within(treePreview).getByRole('button', { name: 'Collapse all' }));
      expect(within(treePreview).queryByText('Men')).not.toBeInTheDocument();
      expect(within(treePreview).queryByText('T-Shirts')).not.toBeInTheDocument();
      expect(within(treePreview).queryByText('Crew Neck')).not.toBeInTheDocument();

      // Expand all reveals all depths including Crew Neck & Size options
      fireEvent.click(within(treePreview).getByRole('button', { name: 'Expand all' }));
      expect(within(treePreview).getByText('T-Shirts')).toBeInTheDocument();
      expect(within(treePreview).getByText('Crew Neck')).toBeInTheDocument();
      expect(within(treePreview).getByText(/options: S \| M \| L/i)).toBeInTheDocument();

      // Rows table pagination
      const nextBtns = screen.getAllByRole('button', { name: /Next/i });
      fireEvent.click(nextBtns[0]);
      await waitFor(() => {
        expect(screen.getByText('105')).toBeInTheDocument();
      });
      expect(screen.getByText('Dropdown and variation attributes require at least one option.')).toBeInTheDocument();

      // Server row state filter
      fireEvent.click(screen.getByRole('button', { name: 'Valid' }));
      await waitFor(() => {
        expect(apiRequest).toHaveBeenCalledWith(
          '/api/products/admin/category-imports/32/rows/?page=1&page_size=100&state=valid'
        );
      });
    });
  });

  describe('5. Confirm (full, valid branches only, nothing valid), 409 errors, and Cancel', () => {
    it('shows Start import dialog with exact text, sends exact file_hash, protects double-click, and handles 409', async () => {
      const job35 = makeCategoryJob({ id: 35, file_hash: 'exact-sha256-hash' });
      let resolveConfirm;
      const confirmPromise = new Promise((res) => {
        resolveConfirm = res;
      });

      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/35/') return Promise.resolve(job35);
        if (endpoint.startsWith('/api/products/admin/category-imports/35/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 1, rows: job35.rows });
        }
        if (endpoint === '/api/products/admin/category-imports/35/confirm/' && opts?.method === 'POST') {
          return confirmPromise;
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule jobId="35" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Start import' })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Start import' }));
      expect(
        screen.getByText(
          'This creates the new categories, attributes and options as INACTIVE. Existing categories are not changed. You will review and activate them afterwards.'
        )
      ).toBeInTheDocument();

      const confirmBtn = screen.getByRole('button', { name: 'Confirm import' });
      fireEvent.click(confirmBtn);
      expect(confirmBtn).toBeDisabled();
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        const calls = apiRequest.mock.calls.filter(([u]) => u === '/api/products/admin/category-imports/35/confirm/');
        expect(calls).toHaveLength(1);
        expect(JSON.parse(calls[0][1].body)).toEqual({ file_hash: 'exact-sha256-hash' });
      });

      await act(async () => {
        resolveConfirm({ job: { ...job35, status: 'importing' }, task_id: 'celery-1' });
      });

      await waitFor(() => {
        expect(screen.getByTestId('cat-importing-banner')).toBeInTheDocument();
      });
    });

    it('handles validation_failed with valid branches (import_valid_only: true) and calm 409 error in dialog', async () => {
      const partialJob = makeCategoryJob({
        id: 36,
        status: 'validation_failed',
        total_rows: 4,
        valid_rows: 2,
        preview_summary: { total_rows: 4, valid_rows: 2, invalid_rows: 2, categories_to_create: 1, attributes_to_create: 1 },
        tree: [
          { name: 'ValidRoot', path: 'ValidRoot', status: 'new', attributes: [], children: [] },
          { name: 'BadRoot', path: 'BadRoot', status: 'invalid', attributes: [], children: [] },
        ],
      });

      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/36/') return Promise.resolve(partialJob);
        if (endpoint.startsWith('/api/products/admin/category-imports/36/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 1, rows: partialJob.rows });
        }
        if (endpoint === '/api/products/admin/category-imports/36/confirm/' && opts?.method === 'POST') {
          return Promise.reject(
            new ApiError('Conflict', 409, { detail: 'Another category import is already running.', code: 'import_in_progress' })
          );
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule jobId="36" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Import valid branches only' })).toBeInTheDocument();
      });
      expect(screen.queryByRole('button', { name: 'Start import' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Import valid branches only' }));
      expect(screen.getByText(/Invalid rows will be skipped and listed in an error file/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Confirm valid branches' }));

      await waitFor(() => {
        const calls = apiRequest.mock.calls.filter(([u]) => u === '/api/products/admin/category-imports/36/confirm/');
        expect(calls).toHaveLength(1);
        expect(JSON.parse(calls[0][1].body)).toEqual({
          file_hash: 'cat-hash-xyz',
          import_valid_only: true,
        });
        expect(screen.getByText('Another category import is already running.')).toBeInTheDocument();
      });
    });

    it('hides import button when nothing valid exists and supports Cancel upload', async () => {
      const nothingValidJob = makeCategoryJob({
        id: 37,
        status: 'validation_failed',
        total_rows: 2,
        valid_rows: 0,
        preview_summary: { total_rows: 2, valid_rows: 0, invalid_rows: 2 },
        tree: [{ name: 'BadRoot', path: 'BadRoot', status: 'invalid', attributes: [], children: [] }],
      });

      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/37/') return Promise.resolve(nothingValidJob);
        if (endpoint.startsWith('/api/products/admin/category-imports/37/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 0, rows: [] });
        }
        if (endpoint === '/api/products/admin/category-imports/37/cancel/' && opts?.method === 'POST') {
          return Promise.resolve({ ...nothingValidJob, status: 'cancelled' });
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule jobId="37" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Download error file/i })).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: 'Upload a corrected file' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Start import' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Import valid branches only' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Cancel this upload' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));

      await waitFor(() => {
        expect(apiRequest).toHaveBeenCalledWith('/api/products/admin/category-imports/37/cancel/', { method: 'POST' });
        expect(screen.getAllByText('Cancelled').length).toBeGreaterThan(0);
      });
    });
  });

  describe('6. Polling (fake timers), queued note, final states, error file download, and unmount cleanup', () => {
    it('polls while importing, shows queued note, stops on completed_with_errors, downloads errors.csv, and stops on unmount', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });

      const importingJob = makeCategoryJob({ id: 50, status: 'importing' });
      const finishedJob = makeCategoryJob({
        id: 50,
        status: 'completed_with_errors',
        categories_created: 1,
        attributes_created: 1,
        options_created: 3,
        failed_count: 1,
        completed_at: '2026-12-16T09:10:00Z',
      });

      let pollCalls = 0;
      apiRequest.mockImplementation((endpoint) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/50/') {
          pollCalls += 1;
          return Promise.resolve(pollCalls >= 2 ? finishedJob : importingJob);
        }
        if (endpoint.startsWith('/api/products/admin/category-imports/50/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 0, rows: [] });
        }
        return Promise.resolve({});
      });

      fetchProtectedFileWithMeta.mockResolvedValueOnce({
        blob: new Blob(['source_row_number,error\n3,Bad row\n'], { type: 'text/csv' }),
        filename: 'category-import-50-errors.csv',
        contentType: 'text/csv; charset=utf-8',
      });

      const { unmount } = render(
        <MemoryRouter>
          <AdminCategoryImportModule jobId="50" />
        </MemoryRouter>
      );

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(
        screen.getByText(
          'Your import is queued or running. This can take a few minutes. You can leave this page and come back.'
        )
      ).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });

      expect(screen.getByText('Import completed with errors')).toBeInTheDocument();
      const countAtFinish = apiRequest.mock.calls.filter(([u]) => u === '/api/products/admin/category-imports/50/').length;

      await act(async () => {
        await vi.advanceTimersByTimeAsync(9000);
      });
      const countLater = apiRequest.mock.calls.filter(([u]) => u === '/api/products/admin/category-imports/50/').length;
      expect(countLater).toBe(countAtFinish);

      // Download errors.csv
      fireEvent.click(screen.getByRole('button', { name: /Download error file/i }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(fetchProtectedFileWithMeta).toHaveBeenCalledWith('/api/products/admin/category-imports/50/errors.csv');

      unmount();
    });

    it('stops polling cleanly when unmounted during importing', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      const importingJob = makeCategoryJob({ id: 55, status: 'importing' });

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/55/') return Promise.resolve(importingJob);
        if (endpoint.startsWith('/api/products/admin/category-imports/55/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 0, rows: [] });
        }
        return Promise.resolve({});
      });

      const { unmount } = render(
        <MemoryRouter>
          <AdminCategoryImportModule jobId="55" />
        </MemoryRouter>
      );

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });

      const before = apiRequest.mock.calls.filter(([u]) => u === '/api/products/admin/category-imports/55/').length;
      unmount();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(9000);
      });
      const after = apiRequest.mock.calls.filter(([u]) => u === '/api/products/admin/category-imports/55/').length;
      expect(after).toBe(before);
    });
  });

  describe('7. Activation (with & without category_ids, warnings panel, 409/400 errors, idempotent repeat click)', () => {
    it('supports Activate all (omitting category_ids), Activate selected (with category_ids), warnings panel, 409/400 errors, and idempotent second click', async () => {
      const completedJob = makeCategoryJob({
        id: 60,
        status: 'completed',
        categories_created: 2,
        created_categories: [
          {
            id: 701,
            path: [
              { id: 10, name: 'Clothing', slug: 'clothing' },
              { id: 20, name: 'Men', slug: 'men' },
              { id: 701, name: 'T-Shirts', slug: 't-shirts' },
            ],
            is_active: false,
          },
          {
            id: 702,
            path: [
              { id: 10, name: 'Clothing', slug: 'clothing' },
              { id: 20, name: 'Men', slug: 'men' },
              { id: 702, name: 'Polos', slug: 'polos' },
            ],
            is_active: false,
          },
        ],
      });
      const createdRows = [
        { row_number: 2, category_path: 'Clothing > Men > T-Shirts', attribute_name: 'Size', state: 'created', created_category_id: 701, created_attribute_id: 91 },
        { row_number: 3, category_path: 'Clothing > Men > Polos', attribute_name: '', state: 'created', created_category_id: 702, created_attribute_id: null },
      ];

      let activateCall = 0;
      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) return Promise.resolve(EMPTY_HISTORY);
        if (endpoint === '/api/products/admin/category-imports/60/') return Promise.resolve(completedJob);
        if (endpoint === '/api/products/admin/category-imports/60/rows/?page=1&page_size=100') {
          return Promise.resolve({ page: 1, page_size: 100, total: 2, rows: createdRows });
        }
        if (endpoint === '/api/products/admin/category-imports/60/activate/' && opts?.method === 'POST') {
          activateCall += 1;
          if (activateCall === 1) {
            // First call: Activate selected ([701]) -> simulate 409 inactive ancestor
            return Promise.reject(
              new ApiError('Conflict', 409, { detail: "Ancestor 'Clothing' is inactive and was not created by this job." })
            );
          }
          if (activateCall === 2) {
            // Second call: Activate all (omits category_ids) -> success with warnings
            return Promise.resolve({
              job_id: 60,
              activated_ids: [701, 702],
              warnings: [
                { category_id: 701, message: 'No commission rule for this category.' },
                { category_id: 702, message: 'No commission rule for this category.' },
              ],
            });
          }
          // Third call: idempotent repeat click
          return Promise.resolve({
            job_id: 60,
            activated_ids: [],
            warnings: [{ category_id: 701, message: 'No commission rule for this category.' }],
          });
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule jobId="60" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('category-activate-panel')).toBeInTheDocument();
      });
      const activatePanel = screen.getByTestId('category-activate-panel');
      expect(within(activatePanel).getByText('These categories are inactive and hidden from the public site.')).toBeInTheDocument();
      expect(within(activatePanel).getByText('Clothing › Men › T-Shirts')).toBeInTheDocument();
      expect(within(activatePanel).getByText('Clothing › Men › Polos')).toBeInTheDocument();

      // Uncheck 702 (Polos) -> activate only [701]
      const polosCheckbox = within(screen.getByText('Clothing › Men › Polos').closest('label')).getByRole('checkbox');
      fireEvent.click(polosCheckbox);
      fireEvent.click(screen.getByRole('button', { name: 'Activate selected categories' }));

      // Exact dialog text check
      expect(
        screen.getByText('Activating makes these categories visible to customers and sellers. Make sure commission rules exist for them first.')
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Confirm activation' }));
      await waitFor(() => {
        expect(screen.getByText("Ancestor 'Clothing' is inactive and was not created by this job.")).toBeInTheDocument();
      });
      const call1Body = JSON.parse(
        apiRequest.mock.calls.filter(([u]) => u === '/api/products/admin/category-imports/60/activate/')[0][1].body
      );
      expect(call1Body).toEqual({ category_ids: [701] });

      // Close dialog, then click "Activate all categories created by this import" (omits category_ids)
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      fireEvent.click(screen.getByRole('button', { name: 'Activate all categories created by this import' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm activation' }));

      await waitFor(() => {
        expect(screen.getByText('Activated category IDs: 701, 702')).toBeInTheDocument();
      });
      const call2Body = JSON.parse(
        apiRequest.mock.calls.filter(([u]) => u === '/api/products/admin/category-imports/60/activate/')[1][1].body
      );
      expect(call2Body).toEqual({});

      // Always-visible warnings panel lists every warning
      const warnPanel = screen.getByTestId('activation-warnings-panel');
      expect(warnPanel).toHaveTextContent('Category #701: No commission rule for this category.');
      expect(warnPanel).toHaveTextContent('Category #702: No commission rule for this category.');

      // Idempotent second click shows calm already-active message
      fireEvent.click(screen.getByRole('button', { name: 'Activate all categories created by this import' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm activation' }));
      await waitFor(() => {
        expect(screen.getByText('All matching categories from this import are already active.')).toBeInTheDocument();
      });
      expect(document.body.textContent).not.toMatch(/\bundefined\b|\bnull\b/i);
    });

    it('renders more than 500 created_categories (including implicit parents), search box, active badges, and uploader_name in history without 500-row limit', async () => {
      const manyCreated = Array.from({ length: 520 }, (_, idx) => {
        const id = 1000 + idx + 1;
        if (idx === 0) {
          return { id, path: 'Apparel (Implicit Parent)', is_active: true };
        }
        return {
          id,
          path: `Apparel > Men > Cat ${idx + 1}`,
          is_active: idx % 10 === 0,
        };
      });

      const bigJob = makeCategoryJob({
        id: 75,
        status: 'completed',
        categories_created: 520,
        created_categories: manyCreated,
      });

      const historyWithUploader = {
        page: 1,
        page_size: 20,
        total: 1,
        jobs: [
          makeCategoryJob({
            id: 75,
            status: 'completed',
            original_filename: 'big-tree.csv',
            categories_created: 520,
            uploader_id: 9,
            uploader_name: 'Catalog Ops Lead',
          }),
        ],
      };

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint.startsWith('/api/products/admin/category-imports/?')) {
          return Promise.resolve(historyWithUploader);
        }
        if (endpoint === '/api/products/admin/category-imports/75/') {
          return Promise.resolve(bigJob);
        }
        if (endpoint === '/api/products/admin/category-imports/75/rows/?page=1&page_size=100') {
          return Promise.resolve({ page: 1, page_size: 100, total: 520, rows: [] });
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <AdminCategoryImportModule jobId="75" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('category-activate-panel')).toBeInTheDocument();
      });

      // Must NOT use the old 500-row rows endpoint
      expect(apiRequest).not.toHaveBeenCalledWith(
        expect.stringContaining('page_size=500')
      );

      // History list displays uploader_name
      expect(screen.getByTestId('category-import-history')).toHaveTextContent('Catalog Ops Lead');

      const activatePanel = screen.getByTestId('category-activate-panel');
      expect(within(activatePanel).getByText(/Select categories created by this import \(520\)/)).toBeInTheDocument();
      expect(within(activatePanel).getByText('Apparel (Implicit Parent)')).toBeInTheDocument();
      expect(within(activatePanel).getByText('Apparel > Men > Cat 520')).toBeInTheDocument();
      expect(within(activatePanel).getAllByText('Active').length).toBeGreaterThan(0);
      expect(within(activatePanel).getAllByText('Inactive').length).toBeGreaterThan(0);

      // Search box narrows the >500 checklist down cleanly
      const searchInput = within(activatePanel).getByLabelText('Search created categories');
      fireEvent.change(searchInput, { target: { value: 'Cat 520' } });
      expect(within(activatePanel).getByText('Apparel > Men > Cat 520')).toBeInTheDocument();
      expect(within(activatePanel).queryByText('Apparel > Men > Cat 2')).not.toBeInTheDocument();
    });
  });

  describe('8. History list & role isolation', () => {
    it('loads history jobs, applies filters and pagination, and enforces role isolation', async () => {
      const historyPage1 = {
        page: 1,
        page_size: 20,
        total: 25,
        jobs: [makeCategoryJob({ id: 91, status: 'completed', categories_created: 4, original_filename: 'hist-1.csv' })],
      };
      const historyPage2 = {
        page: 2,
        page_size: 20,
        total: 25,
        jobs: [makeCategoryJob({ id: 88, status: 'failed', original_filename: 'hist-2.csv' })],
      };

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/admin/category-imports/?page=1&page_size=20') {
          return Promise.resolve(historyPage1);
        }
        if (endpoint === '/api/products/admin/category-imports/?page=2&page_size=20') {
          return Promise.resolve(historyPage2);
        }
        if (endpoint === '/api/products/admin/category-imports/?page=1&page_size=20&status=failed&uploader=3') {
          return Promise.resolve({ page: 1, page_size: 20, total: 1, jobs: historyPage2.jobs });
        }
        return Promise.resolve(EMPTY_HISTORY);
      });

      const { unmount } = render(
        <MemoryRouter>
          <AdminCategoryImportModule />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('hist-1.csv')).toBeInTheDocument();
      });
      expect(screen.getByText('Page 1 · Total jobs: 25')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Next/i }));
      await waitFor(() => {
        expect(screen.getByText('hist-2.csv')).toBeInTheDocument();
      });

      fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'failed' } });
      fireEvent.change(screen.getByLabelText('Uploader user ID'), { target: { value: '3' } });
      fireEvent.click(screen.getByRole('button', { name: /Filter/i }));

      await waitFor(() => {
        expect(apiRequest).toHaveBeenCalledWith(
          '/api/products/admin/category-imports/?page=1&page_size=20&status=failed&uploader=3'
        );
      });
      unmount();

      // Role isolation: customer, seller, warehouse manager, anonymous refused from /admin/category-import
      for (const role of ['customer', 'vendor', 'warehouse_manager']) {
        mockAuthState.isLoggedIn = true;
        mockAuthState.currentUser = { id: 50, role, is_staff: false };
        const r = render(
          <MemoryRouter initialEntries={['/admin/category-import']}>
            <Routes>
              <Route
                path="/admin/category-import"
                element={
                  <ProtectedRoute allowedRoles={getAllowedRolesForRoute('/admin')}>
                    <div>Admin Category Import Secret</div>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        );
        expect(screen.queryByText('Admin Category Import Secret')).not.toBeInTheDocument();
        expect(screen.getByText(/ADMIN/i)).toBeInTheDocument();
        r.unmount();
      }

      mockAuthState.isLoggedIn = false;
      mockAuthState.currentUser = null;
      render(
        <MemoryRouter initialEntries={['/admin/category-import']}>
          <Routes>
            <Route
              path="/admin/category-import"
              element={
                <ProtectedRoute allowedRoles={getAllowedRolesForRoute('/admin')}>
                  <div>Admin Category Import Secret</div>
                </ProtectedRoute>
              }
            />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByText('Login Page')).toBeInTheDocument();
      expect(screen.queryByText('Admin Category Import Secret')).not.toBeInTheDocument();
    });
  });
});
