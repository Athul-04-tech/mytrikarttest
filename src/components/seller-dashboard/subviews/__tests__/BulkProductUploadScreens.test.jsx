import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import SellerProductsView from '../SellerProductsView';
import SellerBulkUploadView from '../SellerBulkUploadView';
import AdminBulkImportsModule from '../../../admin/modules/AdminBulkImportsModule';
import AdminSidebar from '../../../admin/AdminSidebar';
import ProtectedRoute from '../../../routing/ProtectedRoute';
import { getAllowedRolesForRoute } from '../../../../utils/authRouting';
import { BULK_TEMPLATE_NOTES } from '../../../../utils/bulkImportUtils';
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
  currentUser: { id: 10, role: 'vendor', name: 'Seller One', is_staff: false, is_superuser: false },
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

const SAMPLE_CATEGORIES = [
  {
    id: 12,
    name: 'Electronics',
    children: [
      { id: 15, name: 'Audio', children: [] },
    ],
  },
];

const SAMPLE_GUIDE = {
  category_id: 15,
  category: 'Audio',
  columns: [
    'product_key', 'category_id', 'name', 'slug', 'description', 'brand', 'hsn_code',
    'sku_code', 'price', 'mrp', 'stock_quantity', 'variant:5:Color', 'attribute:6:Warranty',
  ],
  attributes: [
    { id: 5, name: 'Color', type: 'dropdown', required: true, variation: true, allowed_options: ['Black', 'White'] },
    { id: 6, name: 'Warranty', type: 'text', required: false, variation: false, allowed_options: [] },
  ],
  warning: 'Keep SKU, HSN, and product_key as text. Excel may already have removed leading zeros before the file is saved.',
};

const EMPTY_SELLER_JOBS = { page: 1, page_size: 100, total: 0, jobs: [] };

function makeValidatedJob(overrides = {}) {
  return {
    job_id: 41,
    status: 'validated',
    mode: 'create_only',
    file_hash: 'abc123def456hash',
    original_filename: 'catalog.csv',
    total_count: 2,
    valid_count: 2,
    valid_groups: 1,
    created_count: 0,
    skipped_count: 0,
    failed_count: 0,
    created_at: '2026-12-14T10:00:00Z',
    confirmed_at: null,
    completed_at: null,
    failure_summary: '',
    rows: [
      {
        row_number: 2,
        product_key: 'P-1',
        sku: 'SKU-1',
        state: 'valid',
        error_code: '',
        error_message: '',
        errors: [],
        column: '',
        product_id: null,
        variant_id: null,
        checklist: {},
      },
      {
        row_number: 3,
        product_key: 'P-1',
        sku: 'SKU-2',
        state: 'valid',
        error_code: '',
        error_message: '',
        errors: [],
        column: '',
        product_id: null,
        variant_id: null,
        checklist: {},
      },
    ],
    ...overrides,
  };
}

describe('Bulk Product Upload Screens (Seller & Admin)', () => {
  let createObjectURLSpy;
  let revokeObjectURLSpy;
  let anchorClickSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.isLoggedIn = true;
    mockAuthState.isResolving = false;
    mockAuthState.currentUser = { id: 10, role: 'vendor', name: 'Seller One', is_staff: false, is_superuser: false };

    createObjectURLSpy = vi.fn(() => 'blob:mock-url');
    revokeObjectURLSpy = vi.fn();
    global.URL.createObjectURL = createObjectURLSpy;
    global.URL.revokeObjectURL = revokeObjectURLSpy;
    anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    anchorClickSpy?.mockRestore();
  });

  describe('1. SellerProductsView entry point', () => {
    it('shows the Bulk upload button beside Add New Product Listing when bulk list returns 200', async () => {
      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') {
          return Promise.resolve(EMPTY_SELLER_JOBS);
        }
        if (endpoint === '/api/products/vendor/products/') return Promise.resolve([]);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        return Promise.resolve([]);
      });

      render(
        <MemoryRouter>
          <SellerProductsView onNavigateToAddProduct={vi.fn()} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('seller-bulk-upload-btn')).toBeInTheDocument();
      });
      expect(screen.getByText('Bulk upload')).toBeInTheDocument();
      expect(screen.getByText('+ Add New Product Listing')).toBeInTheDocument();
      expect(screen.getByTestId('seller-bulk-upload-btn')).toHaveAttribute('href', '/seller/products/bulk-upload');
    });

    it('hides the Bulk upload button quietly when bulk routes return 404', async () => {
      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') {
          return Promise.reject(new ApiError('Not found', 404, { detail: 'Not found.' }));
        }
        if (endpoint === '/api/products/vendor/products/') return Promise.resolve([]);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        return Promise.resolve([]);
      });

      render(
        <MemoryRouter>
          <SellerProductsView onNavigateToAddProduct={vi.fn()} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('No products in catalog yet.')).toBeInTheDocument();
      });
      expect(screen.queryByTestId('seller-bulk-upload-btn')).not.toBeInTheDocument();
      expect(screen.getByText('+ Add New Product Listing')).toBeInTheDocument();
    });
  });

  describe('2. SellerBulkUploadView Step 1: template guide, authenticated download, and 404 hiding', () => {
    it('loads guide on category selection, renders all plain notes, and downloads template with server filename', async () => {
      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/template/guide/?category_id=15') {
          return Promise.resolve(SAMPLE_GUIDE);
        }
        return Promise.resolve({});
      });

      fetchProtectedFileWithMeta.mockResolvedValueOnce({
        blob: new Blob(['product_key,category_id\n'], { type: 'text/csv' }),
        filename: 'product-template-category-15.csv',
        contentType: 'text/csv; charset=utf-8',
      });

      render(
        <MemoryRouter>
          <SellerBulkUploadView />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByLabelText('Template category')).toBeInTheDocument();
      });

      for (const note of BULK_TEMPLATE_NOTES) {
        expect(screen.getByText(note)).toBeInTheDocument();
      }

      fireEvent.change(screen.getByLabelText('Template category'), { target: { value: '15' } });

      await waitFor(() => {
        expect(screen.getByText(SAMPLE_GUIDE.warning)).toBeInTheDocument();
      });
      expect(screen.getByText('Color')).toBeInTheDocument();
      expect(screen.getByText('Black, White')).toBeInTheDocument();
      expect(screen.getByText('Warranty')).toBeInTheDocument();
      expect(screen.getByText('variant:5:Color')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Download template/i }));

      await waitFor(() => {
        expect(fetchProtectedFileWithMeta).toHaveBeenCalledWith(
          '/api/products/vendor/bulk-imports/template/?category_id=15'
        );
      });
      expect(createObjectURLSpy).toHaveBeenCalled();
      expect(anchorClickSpy).toHaveBeenCalled();
    });

    it('hides the upload area and My imports list quietly when feature switch is off (404)', async () => {
      apiRequest.mockRejectedValueOnce(new ApiError('Not found', 404, { detail: 'Not found.' }));

      render(
        <MemoryRouter>
          <SellerBulkUploadView />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('bulk-upload-unavailable')).toBeInTheDocument();
      });
      expect(screen.getByText('This feature is not turned on yet.')).toBeInTheDocument();
      expect(screen.queryByTestId('seller-my-imports')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Upload and check/i })).not.toBeInTheDocument();
    });
  });

  describe('3. Seller server-backed My imports list & pagination', () => {
    it('loads My imports from GET /api/products/vendor/bulk-imports/?page=<n>, paginates, and opens job detail', async () => {
      const page1Jobs = {
        page: 1,
        page_size: 100,
        total: 120,
        jobs: [
          {
            job_id: 205,
            status: 'completed',
            original_filename: 'newest-batch.csv',
            total_count: 10,
            valid_count: 10,
            created_count: 10,
            skipped_count: 0,
            failed_count: 0,
            created_at: '2026-12-14T12:00:00Z',
          },
        ],
      };
      const page2Jobs = {
        page: 2,
        page_size: 100,
        total: 120,
        jobs: [
          {
            job_id: 101,
            status: 'validated',
            original_filename: 'older-batch.csv',
            total_count: 4,
            valid_count: 4,
            created_count: 0,
            skipped_count: 0,
            failed_count: 0,
            created_at: '2026-12-10T08:00:00Z',
          },
        ],
      };
      const job101Detail = makeValidatedJob({
        job_id: 101,
        original_filename: 'older-batch.csv',
        total_count: 4,
        valid_count: 4,
        valid_groups: 2,
      });

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(page1Jobs);
        if (endpoint === '/api/products/vendor/bulk-imports/?page=2') return Promise.resolve(page2Jobs);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/101/') return Promise.resolve(job101Detail);
        if (endpoint.startsWith('/api/products/vendor/bulk-imports/101/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 2, rows: job101Detail.rows });
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <SellerBulkUploadView />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('newest-batch.csv')).toBeInTheDocument();
      });
      expect(screen.getByText('Page 1 · Total imports: 120')).toBeInTheDocument();

      // Go to page 2
      fireEvent.click(screen.getByTestId('my-imports-next'));
      await waitFor(() => {
        expect(screen.getByText('older-batch.csv')).toBeInTheDocument();
      });
      expect(apiRequest).toHaveBeenCalledWith('/api/products/vendor/bulk-imports/?page=2');

      // Click View on job #101 -> opens job detail view
      fireEvent.click(screen.getByRole('button', { name: 'View' }));
      await waitFor(() => {
        expect(screen.getByText('Import Job #101')).toBeInTheDocument();
      });
      expect(screen.getByTestId('job-valid-groups')).toHaveTextContent('Valid products: 2');
    });
  });

  describe('4. Upload file-level errors (400, 409 active job, 409 already imported, 429)', () => {
    const cases = [
      {
        label: '400 bad extension',
        err: new ApiError('Bad request', 400, { file: 'Upload a .csv file.' }),
        expectedText: 'Upload a .csv file.',
      },
      {
        label: '400 too large',
        err: new ApiError('Bad request', 400, { file: 'File exceeds the 5242880 byte limit.' }),
        expectedText: 'File exceeds the 5242880 byte limit.',
      },
      {
        label: '409 active job',
        err: new ApiError('Conflict', 409, { detail: 'A bulk import job is already active for this seller.' }),
        expectedText: 'A bulk import job is already active for this seller.',
      },
      {
        label: '409 already imported',
        err: new ApiError('Conflict', 409, { detail: 'This file was already imported.' }),
        expectedText: 'This file was already imported.',
      },
      {
        label: '429 throttled',
        err: new ApiError('Too many requests', 429, { detail: 'Request was throttled. Expected available in 300 seconds.' }),
        expectedText: 'Request was throttled. Expected available in 300 seconds.',
      },
    ];

    it.each(cases)('shows server error cleanly for $label', async ({ err, expectedText }) => {
      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/' && opts?.method === 'POST') return Promise.reject(err);
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <SellerBulkUploadView />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/CSV file/i)).toBeInTheDocument();
      });

      const file = new File(['product_key\nP1'], 'products.csv', { type: 'text/csv' });
      fireEvent.change(screen.getByLabelText(/CSV file/i), { target: { files: [file] } });
      fireEvent.click(screen.getByRole('button', { name: /Upload and check/i }));

      await waitFor(() => {
        expect(screen.getByText(expectedText)).toBeInTheDocument();
      });
    });
  });

  describe('5. Preview table, valid_groups display & button logic, confirm, 409, cancel, double-click protection', () => {
    it('renders preview rows with Valid products count, filters/paginates via server, and confirms with valid_groups dialog text & exact file_hash', async () => {
      const validatedJob = makeValidatedJob({ total_count: 150, valid_count: 150, valid_groups: 75, failed_count: 0 });
      let resolveConfirm;
      const confirmPromise = new Promise((resolve) => {
        resolveConfirm = resolve;
      });

      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/' && opts?.method === 'POST') return Promise.resolve(validatedJob);
        if (endpoint === '/api/products/vendor/bulk-imports/41/rows/?page=1&state=valid') {
          return Promise.resolve({ page: 1, page_size: 100, total: 150, rows: validatedJob.rows });
        }
        if (endpoint === '/api/products/vendor/bulk-imports/41/rows/?page=2&state=valid') {
          return Promise.resolve({
            page: 2,
            page_size: 100,
            total: 150,
            rows: [
              {
                row_number: 102,
                product_key: 'P-102',
                sku: 'SKU-102',
                state: 'valid',
                error_code: '',
                error_message: '',
                errors: [],
                column: '',
                product_id: null,
                variant_id: null,
                checklist: {},
              },
            ],
          });
        }
        if (endpoint === '/api/products/vendor/bulk-imports/41/confirm/' && opts?.method === 'POST') {
          return confirmPromise;
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <SellerBulkUploadView />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByLabelText(/CSV file/i)).toBeInTheDocument();
      });

      const file = new File(['a,b\n1,2'], 'catalog.csv', { type: 'text/csv' });
      fireEvent.change(screen.getByLabelText(/CSV file/i), { target: { files: [file] } });
      fireEvent.click(screen.getByRole('button', { name: /Upload and check/i }));

      await waitFor(() => {
        expect(screen.getByTestId('job-total-count')).toHaveTextContent('150');
      });
      expect(screen.getByTestId('job-valid-groups')).toHaveTextContent('Valid products: 75');
      expect(screen.getByText('SKU-1')).toBeInTheDocument();

      // Filter by valid
      fireEvent.click(screen.getByRole('button', { name: 'Valid' }));
      await waitFor(() => {
        expect(apiRequest).toHaveBeenCalledWith('/api/products/vendor/bulk-imports/41/rows/?page=1&state=valid');
      });

      // Server pagination next page
      fireEvent.click(screen.getByRole('button', { name: /Next/i }));
      await waitFor(() => {
        expect(screen.getByText('SKU-102')).toBeInTheDocument();
      });
      expect(screen.getByText('102')).toBeInTheDocument();

      // Open Start import dialog and verify valid_groups text
      fireEvent.click(screen.getByRole('button', { name: 'Start import' }));
      expect(
        screen.getByText(/75 products will be added as drafts\./i)
      ).toBeInTheDocument();

      const confirmBtn = screen.getByRole('button', { name: 'Confirm import' });
      fireEvent.click(confirmBtn);
      // Double-click protection: disabled while in flight
      expect(confirmBtn).toBeDisabled();
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        const confirmCalls = apiRequest.mock.calls.filter(([url]) => url === '/api/products/vendor/bulk-imports/41/confirm/');
        expect(confirmCalls).toHaveLength(1);
        expect(JSON.parse(confirmCalls[0][1].body)).toEqual({ file_hash: 'abc123def456hash' });
      });

      await act(async () => {
        resolveConfirm({ job_id: 41, status: 'importing', valid_groups: 75 });
      });

      await waitFor(() => {
        expect(screen.getByTestId('importing-status-banner')).toBeInTheDocument();
      });
    });

    it('shows Import valid products only when valid_groups > 0, shows valid_groups in dialog, and handles 409 calmly', async () => {
      const partialJob = makeValidatedJob({
        job_id: 42,
        status: 'validation_failed',
        total_count: 3,
        valid_count: 2,
        valid_groups: 1,
        failed_count: 1,
        rows: [
          { row_number: 2, product_key: 'P-1', sku: 'SKU-1', state: 'valid', error_code: '', error_message: '', errors: [], column: '', product_id: null, variant_id: null, checklist: {} },
          { row_number: 3, product_key: 'P-2', sku: 'SKU-2', state: 'invalid', error_code: 'hsn_format', error_message: 'HSN must contain 4, 6, or 8 digits.', errors: [], column: 'hsn_code', product_id: null, variant_id: null, checklist: {} },
        ],
      });

      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/42/') return Promise.resolve(partialJob);
        if (endpoint.startsWith('/api/products/vendor/bulk-imports/42/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 2, rows: partialJob.rows });
        }
        if (endpoint === '/api/products/vendor/bulk-imports/42/confirm/' && opts?.method === 'POST') {
          return Promise.reject(new ApiError('Conflict', 409, { detail: 'Preview expired; upload the file again.' }));
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <SellerBulkUploadView initialJobId="42" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Import valid products only' })).toBeInTheDocument();
      });
      expect(screen.getByTestId('job-valid-groups')).toHaveTextContent('Valid products: 1');
      expect(screen.queryByRole('button', { name: 'Start import' })).not.toBeInTheDocument();
      expect(screen.getByText('HSN must contain 4, 6, or 8 digits.')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Import valid products only' }));
      expect(screen.getByText(/1 products will be added as drafts\./i)).toBeInTheDocument();
      expect(screen.getByText(/Invalid rows will be skipped and listed in an error file/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Confirm valid-only import' }));

      await waitFor(() => {
        const confirmCalls = apiRequest.mock.calls.filter(([url]) => url === '/api/products/vendor/bulk-imports/42/confirm/');
        expect(confirmCalls).toHaveLength(1);
        expect(JSON.parse(confirmCalls[0][1].body)).toEqual({
          file_hash: 'abc123def456hash',
          import_valid_only: true,
        });
        expect(screen.getByText('Preview expired; upload the file again.')).toBeInTheDocument();
      });
    });

    it('hides Import valid products only when valid_groups is 0 even if valid_count > 0, and supports cancel upload', async () => {
      const zeroValidGroupsJob = makeValidatedJob({
        job_id: 43,
        status: 'validation_failed',
        total_count: 2,
        valid_count: 1, // One valid variant row, but its product group also has an invalid variant row!
        valid_groups: 0,
        failed_count: 1,
        rows: [
          { row_number: 2, product_key: 'P-1', sku: 'SKU-1', state: 'valid', error_code: '', error_message: '', errors: [], column: '', product_id: null, variant_id: null, checklist: {} },
          { row_number: 3, product_key: 'P-1', sku: '', state: 'invalid', error_code: 'required', error_message: 'SKU is required.', errors: [], column: 'sku_code', product_id: null, variant_id: null, checklist: {} },
        ],
      });

      apiRequest.mockImplementation((endpoint, opts) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/43/') return Promise.resolve(zeroValidGroupsJob);
        if (endpoint.startsWith('/api/products/vendor/bulk-imports/43/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 2, rows: zeroValidGroupsJob.rows });
        }
        if (endpoint === '/api/products/vendor/bulk-imports/43/cancel/' && opts?.method === 'POST') {
          return Promise.resolve({ job_id: 43, status: 'cancelled' });
        }
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <SellerBulkUploadView initialJobId="43" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Download error file/i })).toBeInTheDocument();
      });
      expect(screen.getByTestId('job-valid-groups')).toHaveTextContent('Valid products: 0');
      expect(screen.getByRole('button', { name: 'Upload a corrected file' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Start import' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Import valid products only' })).not.toBeInTheDocument();

      // Cancel this upload
      fireEvent.click(screen.getByRole('button', { name: 'Cancel this upload' }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));

      await waitFor(() => {
        expect(apiRequest).toHaveBeenCalledWith('/api/products/vendor/bulk-imports/43/cancel/', { method: 'POST' });
        expect(screen.getAllByText('Cancelled').length).toBeGreaterThan(0);
      });
    });
  });

  describe('6. Progress polling (fake timers), final states, checklist, edit link, errors.csv download', () => {
    it('polls while importing, shows queued note, stops on completed_with_errors, shows checklist & edit link, and downloads errors.csv', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });

      const importingJob = makeValidatedJob({
        job_id: 50,
        status: 'importing',
        total_count: 2,
        valid_count: 1,
        valid_groups: 1,
        created_count: 0,
        skipped_count: 0,
        failed_count: 1,
      });

      const finishedJob = {
        ...importingJob,
        status: 'completed_with_errors',
        created_count: 1,
        skipped_count: 0,
        failed_count: 1,
        completed_at: '2026-12-14T10:05:00Z',
      };

      const finalRows = [
        {
          row_number: 2,
          product_key: 'P-1',
          sku: 'SKU-CREATED',
          state: 'created',
          error_code: '',
          error_message: '',
          errors: [],
          column: '',
          product_id: 901,
          variant_id: 9001,
          checklist: {
            needs_image: true,
            needs_brand_authorization: true,
            needs_required_attributes: ['Size'],
          },
        },
        {
          row_number: 3,
          product_key: 'P-2',
          sku: 'SKU-BAD',
          state: 'failed',
          error_code: 'group_import_failed',
          error_message: 'HSN is not configured.',
          errors: [],
          column: 'hsn_code',
          product_id: null,
          variant_id: null,
          checklist: {},
        },
      ];

      let pollCount = 0;
      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/50/') {
          pollCount += 1;
          return Promise.resolve(pollCount >= 2 ? finishedJob : importingJob);
        }
        if (endpoint.startsWith('/api/products/vendor/bulk-imports/50/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 2, rows: pollCount >= 2 ? finalRows : [] });
        }
        return Promise.resolve({});
      });

      fetchProtectedFileWithMeta.mockResolvedValueOnce({
        blob: new Blob(['source_row_number,error\n3,HSN is not configured.\n'], { type: 'text/csv' }),
        filename: 'bulk-import-50-errors.csv',
        contentType: 'text/csv; charset=utf-8',
      });

      const { unmount } = render(
        <MemoryRouter>
          <SellerBulkUploadView initialJobId="50" />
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
          'Your import is queued or running. This can take a few minutes. You can leave this page and come back; your job stays in your imports list.'
        )
      ).toBeInTheDocument();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });

      expect(screen.getByText('Import completed with errors')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Edit draft product #901/i })).toHaveAttribute(
        'href',
        '/seller/products/901/edit'
      );
      expect(screen.getByText('Add at least one image')).toBeInTheDocument();
      expect(screen.getByText('Upload the brand authorization document')).toBeInTheDocument();
      expect(screen.getByText(/Fill the required details/i)).toBeInTheDocument();

      const callsAfterComplete = apiRequest.mock.calls.filter(([u]) => u === '/api/products/vendor/bulk-imports/50/').length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(9000);
      });
      const callsLater = apiRequest.mock.calls.filter(([u]) => u === '/api/products/vendor/bulk-imports/50/').length;
      expect(callsLater).toBe(callsAfterComplete);

      fireEvent.click(screen.getByRole('button', { name: /Download error file/i }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(fetchProtectedFileWithMeta).toHaveBeenCalledWith('/api/products/vendor/bulk-imports/50/errors.csv');
      expect(document.body.textContent).not.toMatch(/\bundefined\b|\bnull\b/i);

      unmount();
    });

    it('stops polling cleanly when unmounted while importing', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      const importingJob = makeValidatedJob({ job_id: 52, status: 'importing' });

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/52/') return Promise.resolve(importingJob);
        if (endpoint.startsWith('/api/products/vendor/bulk-imports/52/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 0, rows: [] });
        }
        return Promise.resolve({});
      });

      const { unmount } = render(
        <MemoryRouter>
          <SellerBulkUploadView initialJobId="52" />
        </MemoryRouter>
      );

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(screen.getByTestId('importing-status-banner')).toBeInTheDocument();
      const callsBeforeUnmount = apiRequest.mock.calls.filter(([u]) => u === '/api/products/vendor/bulk-imports/52/').length;
      unmount();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(12000);
      });

      const callsAfterUnmount = apiRequest.mock.calls.filter(([u]) => u === '/api/products/vendor/bulk-imports/52/').length;
      expect(callsAfterUnmount).toBe(callsBeforeUnmount);
    });

    it('renders failed job summary and handles another seller job 404 calmly on initialJobId', async () => {
      const failedJob = makeValidatedJob({
        job_id: 51,
        status: 'failed',
        valid_groups: 0,
        failed_count: 1,
        failure_summary: 'Import did not complete. Upload the file again; existing products are skipped.',
      });

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(SAMPLE_CATEGORIES);
        if (endpoint === '/api/products/vendor/bulk-imports/51/') return Promise.resolve(failedJob);
        if (endpoint.startsWith('/api/products/vendor/bulk-imports/51/rows/')) {
          return Promise.resolve({ page: 1, page_size: 100, total: 0, rows: [] });
        }
        if (endpoint === '/api/products/vendor/bulk-imports/999/') {
          return Promise.reject(new ApiError('Not found', 404, { detail: 'No BulkImportJob matches the given query.' }));
        }
        return Promise.resolve({});
      });

      const { unmount } = render(
        <MemoryRouter>
          <SellerBulkUploadView initialJobId="51" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(
          screen.getByText('Import did not complete. Upload the file again; existing products are skipped.')
        ).toBeInTheDocument();
      });
      unmount();

      // Another seller's job returns 404 -> calm message, upload area stays intact
      render(
        <MemoryRouter>
          <SellerBulkUploadView initialJobId="999" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Import job not found.')).toBeInTheDocument();
      });
      expect(screen.getByTestId('seller-my-imports')).toBeInTheDocument();
    });
  });

  describe('7. Admin screens: sidebar visibility, seller name & ID, valid_groups, read-only list & detail, and role isolation', () => {
    it('shows Product imports in AdminSidebar when 200 and hides quietly on 404 or 403', async () => {
      mockAuthState.currentUser = { id: 1, role: 'admin', is_staff: true, is_superuser: false };
      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/admin/bulk-imports/?page=1') {
          return Promise.resolve({ page: 1, page_size: 100, total: 0, jobs: [] });
        }
        return Promise.reject(new ApiError('Not found', 404));
      });

      const { unmount } = render(
        <MemoryRouter initialEntries={['/admin']}>
          <AdminSidebar searchQuery="" setSearchQuery={vi.fn()} isMobileOpen={false} onCloseMobile={vi.fn()} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('admin-nav-product-imports')).toBeInTheDocument();
      });
      unmount();

      apiRequest.mockRejectedValue(new ApiError('Not found', 404));
      render(
        <MemoryRouter initialEntries={['/admin']}>
          <AdminSidebar searchQuery="" setSearchQuery={vi.fn()} isMobileOpen={false} onCloseMobile={vi.fn()} />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(apiRequest).toHaveBeenCalledWith('/api/products/admin/bulk-imports/?page=1');
      });
      expect(screen.queryByTestId('admin-nav-product-imports')).not.toBeInTheDocument();
    });

    it('renders read-only admin job list & detail with seller name (#id), fallback em-dash, valid_groups, and filters', async () => {
      mockAuthState.currentUser = { id: 1, role: 'admin', is_staff: true, is_superuser: false };
      const sampleAdminJob = {
        job_id: 77,
        vendor_id: 5,
        vendor_name: 'Acme Traders',
        status: 'completed_with_errors',
        mode: 'create_only',
        file_hash: 'deadbeef1234',
        original_filename: 'bulk-dec.csv',
        total_count: 5,
        valid_count: 4,
        valid_groups: 2,
        created_count: 4,
        skipped_count: 0,
        failed_count: 1,
        created_at: '2026-12-14T09:00:00Z',
        confirmed_at: '2026-12-14T09:02:00Z',
        completed_at: '2026-12-14T09:03:00Z',
        failure_summary: '',
        rows: [
          {
            row_number: 2,
            product_key: 'P1',
            sku: 'SKU-A',
            state: 'created',
            error_code: '',
            error_message: '',
            errors: [],
            column: '',
            product_id: 301,
            variant_id: 401,
            checklist: { needs_image: true, needs_brand_authorization: false, needs_required_attributes: [] },
          },
          {
            row_number: 3,
            product_key: 'P2',
            sku: 'SKU-B',
            state: 'invalid',
            error_code: 'money_invalid',
            error_message: 'Enter a decimal amount with at most 2 decimal places.',
            errors: [],
            column: 'price',
            product_id: null,
            variant_id: null,
            checklist: {},
          },
        ],
      };

      const missingVendorJob = {
        job_id: 78,
        status: 'failed',
        original_filename: 'orphan.csv',
        total_count: 1,
        valid_count: 0,
        valid_groups: 0,
        created_count: 0,
        skipped_count: 0,
        failed_count: 1,
        created_at: '2026-12-14T08:00:00Z',
      };

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/admin/bulk-imports/?page=1') {
          return Promise.resolve({ page: 1, page_size: 100, total: 2, jobs: [sampleAdminJob, missingVendorJob] });
        }
        if (endpoint === '/api/products/admin/bulk-imports/?page=1&vendor=5&status=failed&created_after=bad-date') {
          return Promise.reject(new ApiError('Bad request', 400, { created_after: 'Use YYYY-MM-DD.' }));
        }
        if (endpoint === '/api/products/admin/bulk-imports/77/') {
          return Promise.resolve(sampleAdminJob);
        }
        return Promise.resolve({ page: 1, page_size: 100, total: 0, jobs: [] });
      });

      const { unmount } = render(
        <MemoryRouter initialEntries={['/admin/product-imports']}>
          <AdminBulkImportsModule />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('bulk-dec.csv')).toBeInTheDocument();
      });
      expect(screen.getByText('Acme Traders (#5)')).toBeInTheDocument();
      expect(screen.getByText('orphan.csv')).toBeInTheDocument();
      expect(screen.getAllByText('—').length).toBeGreaterThan(0);
      expect(
        screen.getByText('Imported products are drafts. The seller must add images and submit them for review.')
      ).toBeInTheDocument();

      // Test server filter & 400 field error
      fireEvent.change(screen.getByLabelText('Seller ID'), { target: { value: '5' } });
      fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'failed' } });
      fireEvent.change(screen.getByLabelText('Created from (YYYY-MM-DD)'), { target: { value: 'bad-date' } });
      fireEvent.click(screen.getByRole('button', { name: /Filter/i }));

      await waitFor(() => {
        expect(screen.getByText('Use YYYY-MM-DD.')).toBeInTheDocument();
      });

      unmount();

      // Detail view: seller name (#id) in header + valid_groups + strictly read-only
      render(
        <MemoryRouter initialEntries={['/admin/product-imports/77']}>
          <AdminBulkImportsModule jobId="77" />
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Product #301 / Variant #401')).toBeInTheDocument();
      });
      expect(screen.getByTestId('admin-detail-seller-header')).toHaveTextContent('Seller: Acme Traders (#5)');
      expect(screen.getByTestId('admin-detail-valid-groups')).toHaveTextContent('Valid products: 2');
      expect(screen.getByText('Enter a decimal amount with at most 2 decimal places.')).toBeInTheDocument();
      expect(
        screen.getByText('Imported products are drafts. The seller must add images and submit them for review.')
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Start import|Retry|Delete|Cancel|Edit|Create/i })).not.toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/\bundefined\b|\bnull\b/i);
    });

    it('enforces role isolation via ProtectedRoute & authRouting for seller and admin routes', () => {
      mockAuthState.isLoggedIn = true;
      mockAuthState.currentUser = { id: 99, role: 'customer', is_staff: false };

      const { unmount } = render(
        <MemoryRouter initialEntries={['/seller/products/bulk-upload']}>
          <Routes>
            <Route
              path="/seller/products/bulk-upload"
              element={
                <ProtectedRoute allowedRoles={getAllowedRolesForRoute('/seller/dashboard')}>
                  <div>Seller Bulk Area</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.queryByText('Seller Bulk Area')).not.toBeInTheDocument();
      expect(screen.getByText(/VENDOR or SELLER/i)).toBeInTheDocument();
      unmount();

      mockAuthState.currentUser = { id: 10, role: 'vendor', is_staff: false };
      const r2 = render(
        <MemoryRouter initialEntries={['/admin/product-imports']}>
          <Routes>
            <Route
              path="/admin/product-imports"
              element={
                <ProtectedRoute allowedRoles={getAllowedRolesForRoute('/admin')}>
                  <div>Admin Bulk Area</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.queryByText('Admin Bulk Area')).not.toBeInTheDocument();
      expect(screen.getByText(/ADMIN/i)).toBeInTheDocument();
      r2.unmount();

      mockAuthState.currentUser = { id: 30, role: 'warehouse_manager', is_staff: false };
      const r3 = render(
        <MemoryRouter initialEntries={['/seller/products/bulk-upload']}>
          <Routes>
            <Route
              path="/seller/products/bulk-upload"
              element={
                <ProtectedRoute allowedRoles={getAllowedRolesForRoute('/seller/dashboard')}>
                  <div>Seller Bulk Area</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.queryByText('Seller Bulk Area')).not.toBeInTheDocument();
      r3.unmount();

      mockAuthState.isLoggedIn = false;
      mockAuthState.currentUser = null;
      render(
        <MemoryRouter initialEntries={['/admin/product-imports']}>
          <Routes>
            <Route
              path="/admin/product-imports"
              element={
                <ProtectedRoute allowedRoles={getAllowedRolesForRoute('/admin')}>
                  <div>Admin Bulk Area</div>
                </ProtectedRoute>
              }
            />
            <Route path="/login" element={<div>Login Page</div>} />
          </Routes>
        </MemoryRouter>
      );
      expect(screen.getByText('Login Page')).toBeInTheDocument();
      expect(screen.queryByText('Admin Bulk Area')).not.toBeInTheDocument();
    });
  });

  describe('7. Category depth search & multi-level filtering in SellerBulkUploadView and SellerProductsView', () => {
    const DEEP_TREE = [
      {
        id: 10,
        name: "Men's Fashion",
        slug: 'mens-fashion',
        has_children: true,
        children: [
          {
            id: 20,
            name: "Men's Clothing",
            slug: 'mens-clothing',
            has_children: true,
            children: [
              {
                id: 30,
                name: 'Shirts',
                slug: 'mens-shirts',
                has_children: true,
                children: [
                  { id: 40, name: 'Casual Shirts', slug: 'mens-casual-shirts', has_children: false, children: [] },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 110,
        name: "Women's Fashion",
        slug: 'womens-fashion',
        has_children: true,
        children: [
          {
            id: 120,
            name: 'Western Wear',
            slug: 'western-wear',
            has_children: true,
            children: [
              { id: 130, name: 'Shirts', slug: 'womens-shirts', has_children: false, children: [] },
            ],
          },
        ],
      },
    ];

    it('filters template categories by search text and marks categories with sub-categories in SellerBulkUploadView', async () => {
      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/categories/') return Promise.resolve(DEEP_TREE);
        return Promise.resolve({});
      });

      render(
        <MemoryRouter>
          <SellerBulkUploadView />
        </MemoryRouter>
      );

      const select = await screen.findByLabelText('Template category');
      await waitFor(() => {
        expect(select.querySelectorAll('option').length).toBeGreaterThan(1);
      });

      const optionTexts = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
      expect(optionTexts).toContain("Men's Fashion › Men's Clothing › Shirts (has sub-categories)");
      expect(optionTexts).toContain("Men's Fashion › Men's Clothing › Shirts › Casual Shirts");

      const searchInput = screen.getByLabelText('Search template category');
      fireEvent.change(searchInput, { target: { value: 'western wear' } });

      const filteredTexts = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
      expect(filteredTexts).toContain("Women's Fashion › Western Wear (has sub-categories)");
      expect(filteredTexts).toContain("Women's Fashion › Western Wear › Shirts");
      expect(filteredTexts).not.toContain("Men's Fashion › Men's Clothing › Shirts (has sub-categories)");
    });

    it('supports 3 and 4 level cascading path selector in SellerProductsView without mixing duplicate category names', async () => {
      const sellerProducts = [
        { id: 1, name: 'Men Oxford Casual Shirt', category: 40, category_name: 'Casual Shirts', status: 'published', variants: [] },
        { id: 2, name: 'Men Dress Shirt', category: 30, category_name: 'Shirts', status: 'published', variants: [] },
        { id: 3, name: 'Women Western Shirt', category: 130, category_name: 'Shirts', status: 'published', variants: [] },
      ];

      apiRequest.mockImplementation((endpoint) => {
        if (endpoint === '/api/products/vendor/bulk-imports/?page=1') return Promise.resolve(EMPTY_SELLER_JOBS);
        if (endpoint === '/api/products/vendor/products/') return Promise.resolve(sellerProducts);
        if (endpoint === '/api/products/categories/') return Promise.resolve(DEEP_TREE);
        return Promise.resolve([]);
      });

      render(
        <MemoryRouter>
          <SellerProductsView onNavigateToAddProduct={vi.fn()} />
        </MemoryRouter>
      );

      expect(await screen.findByText('Men Oxford Casual Shirt')).toBeInTheDocument();
      expect(screen.getByText('Women Western Shirt')).toBeInTheDocument();
      expect(screen.getAllByText('No SKUs configured').length).toBeGreaterThan(0);
      expect(
        screen.getAllByText('This product has no price or stock set, so it is not purchasable in the store. Edit it and add a price and stock.').length
      ).toBeGreaterThan(0);

      // Drill down Level 1 -> Level 2 -> Level 3 (Men's Shirts) -> Level 4 (Casual Shirts)
      fireEvent.change(screen.getByTestId('seller-category-level-select-0'), { target: { value: '10' } });
      fireEvent.change(screen.getByTestId('seller-category-level-select-1'), { target: { value: '20' } });
      fireEvent.change(screen.getByTestId('seller-category-level-select-2'), { target: { value: '30' } });

      // At Level 3 (Men's Shirts), Men Dress Shirt + Men Oxford Casual Shirt appear, Women Western Shirt is excluded
      expect(screen.getByText('Men Oxford Casual Shirt')).toBeInTheDocument();
      expect(screen.getByText('Men Dress Shirt')).toBeInTheDocument();
      expect(screen.queryByText('Women Western Shirt')).not.toBeInTheDocument();

      // Select Level 4 (Casual Shirts)
      fireEvent.change(screen.getByTestId('seller-category-level-select-3'), { target: { value: '40' } });
      expect(screen.getByText('Men Oxford Casual Shirt')).toBeInTheDocument();
      expect(screen.queryByText('Men Dress Shirt')).not.toBeInTheDocument();
    });
  });
});
