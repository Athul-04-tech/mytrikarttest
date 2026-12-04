import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route, useParams } from 'react-router-dom';
import ReportCenterModule from '../ReportCenterModule';
import AdminSidebar from '../../AdminSidebar';
import ProtectedRoute from '../../../routing/ProtectedRoute';
import AuthContext from '../../../../context/AuthContext';
import { ToastProvider } from '../../../../context/ToastContext';
import * as apiModule from '../../../../utils/api';
import { isRouteAllowedForRole } from '../../../../utils/authRouting';

const SAMPLE_REGISTRY = {
  reports: [
    {
      key: 'S1',
      status: 'BUILT complete',
      sensitive: false,
      title: 'Sales summary',
      category: 'Sales and orders',
      description: 'Date basis: order date. Only orders that are paid are counted.',
      date_basis: 'order date',
      filters: ['date_from', 'date_to', 'group_by'],
      columns: [
        { key: 'period', label: 'Period', type: 'date' },
        { key: 'orders', label: 'Orders', type: 'integer' },
        { key: 'taxable_value', label: 'Taxable Value', type: 'money' },
        { key: 'grand_total', label: 'Grand Total', type: 'money' },
      ],
      column_groups: {},
    },
    {
      key: 'S4',
      status: 'BUILT complete',
      sensitive: false,
      title: 'Cancellations and refunds register',
      category: 'Sales and orders',
      description: 'Cancelled parcels and successful refunds.',
      date_basis: 'cancellation request created date / refund recorded date',
      filters: ['date_from', 'date_to'],
      columns: [
        { key: 'record_type', label: 'Record Type', type: 'text' },
        { key: 'breakdown', label: 'Breakdown', type: 'text' },
      ],
      column_groups: {},
    },
    {
      key: 'T1',
      status: 'BUILT complete',
      sensitive: true,
      title: 'GST sales report',
      category: 'Tax',
      description: 'Saved order-line tax snapshots grouped by seller, HSN, rate and state.',
      date_basis: 'Date basis: order date. Only orders that are paid are counted.',
      filters: ['date_from', 'date_to', 'seller', 'state', 'hsn', 'rate'],
      columns: [
        { key: 'seller', label: 'Seller', type: 'text' },
        { key: 'hsn', label: 'Hsn', type: 'text' },
        { key: 'rate', label: 'Rate', type: 'rate' },
        { key: 'taxable_value', label: 'Taxable Value', type: 'money' },
        { key: 'total_tax', label: 'Total Tax', type: 'money' },
      ],
      column_groups: {},
    },
    {
      key: 'T7',
      status: 'BUILT complete',
      sensitive: true,
      title: 'GST TCS ledger',
      category: 'Tax',
      description: 'Summary mode groups TCS ledger rows by seller and month.',
      date_basis: 'ledger created date',
      filters: ['date_from', 'date_to', 'seller', 'mode'],
      columns: [
        { key: 'vendor__business_name', label: 'Vendor Business Name', type: 'text' },
        { key: 'rate_applied', label: 'Rate Applied', type: 'rate' },
        { key: 'rule_verified_now', label: 'current status of the rule, not a snapshot', type: 'text' },
        { key: 'amount', label: 'Amount', type: 'money' },
      ],
      column_groups: {},
    },
    {
      key: 'T10',
      status: 'BUILT complete',
      sensitive: true,
      title: 'Annual tax summary',
      category: 'Tax',
      description: 'Sales tax follows order date; TCS, TDS and fee GST follow ledger date.',
      date_basis: 'Date basis: order date. Only orders that are paid are counted.',
      filters: ['date_from', 'date_to', 'financial_year'],
      columns: [
        { key: 'month', label: 'Month', type: 'date' },
        { key: 'sales_tax_by_order_date', label: 'Sales Tax By Order Date', type: 'money' },
        { key: 'tcs_by_ledger_date', label: 'Tcs By Ledger Date', type: 'money' },
      ],
      column_groups: {
        'Sales tax (by order date)': ['sales_tax_by_order_date'],
        'TCS, TDS and fee GST (by ledger date)': ['tcs_by_ledger_date'],
      },
    },
  ],
};

function renderModule({
  initialPath = '/admin/report-center',
  user = { id: 50, username: 'staff_admin', role: 'admin', is_staff: true, is_superuser: false },
  logout = vi.fn(),
} = {}) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthContext.Provider value={{ isLoggedIn: true, currentUser: user, logout }}>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<div data-testid="login-page">Login Page</div>} />
            <Route path="/admin/report-center" element={<ReportCenterModule reportKey="" />} />
            <Route
              path="/admin/report-center/:recordId"
              element={<ReportKeyWrapper />}
            />
          </Routes>
        </ToastProvider>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

function ReportKeyWrapper() {
  const { recordId } = useParams();
  return <ReportCenterModule reportKey={recordId || ''} />;
}

describe('Admin Report Center Screens', () => {
  let apiRequestSpy;

  beforeEach(() => {
    vi.restoreAllMocks();
    apiRequestSpy = vi.spyOn(apiModule, 'apiRequest');
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('1. renders catalogue grouped by category with Tax badges and filters by title client-side', async () => {
    apiRequestSpy.mockResolvedValueOnce(SAMPLE_REGISTRY);

    renderModule();

    expect(await screen.findByTestId('report-category-sales-and-orders')).toBeInTheDocument();
    expect(screen.getByTestId('report-category-tax')).toBeInTheDocument();

    // Titles and descriptions from server
    expect(screen.getByTestId('report-card-S1')).toHaveTextContent('Sales summary');
    expect(screen.getByTestId('report-card-S1')).toHaveTextContent(
      'Date basis: order date. Only orders that are paid are counted.'
    );

    // Tax reports show badge; Sales reports do not
    expect(screen.queryByTestId('tax-badge-S1')).not.toBeInTheDocument();
    expect(screen.getByTestId('tax-badge-T1')).toHaveTextContent(
      'Supporting data, not a filed return'
    );
    expect(screen.getByTestId('tax-badge-T10')).toHaveTextContent(
      'Supporting data, not a filed return'
    );

    // Search filters by title client-side (no additional API call)
    fireEvent.change(screen.getByTestId('report-catalogue-search'), {
      target: { value: 'Annual tax' },
    });
    expect(screen.getByTestId('report-card-T10')).toBeInTheDocument();
    expect(screen.queryByTestId('report-card-S1')).not.toBeInTheDocument();
    expect(apiRequestSpy).toHaveBeenCalledTimes(1);
  });

  it('2. builds filter forms strictly from server filter declarations per report', async () => {
    // S1: date_from, date_to, group_by (select)
    apiRequestSpy.mockResolvedValueOnce(SAMPLE_REGISTRY);
    const { unmount } = renderModule({ initialPath: '/admin/report-center/S1' });

    expect(await screen.findByTestId('report-filter-form')).toBeInTheDocument();
    expect(screen.getByTestId('report-input-date_from')).toHaveAttribute('type', 'date');
    expect(screen.getByTestId('report-input-date_to')).toHaveAttribute('type', 'date');
    expect(screen.getByTestId('report-input-group_by').tagName).toBe('SELECT');
    expect(screen.queryByTestId('report-input-hsn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('report-input-mode')).not.toBeInTheDocument();
    unmount();

    // T1: date_from, date_to, seller, state, hsn, rate
    apiRequestSpy.mockResolvedValueOnce(SAMPLE_REGISTRY);
    const { unmount: unmountT1 } = renderModule({ initialPath: '/admin/report-center/T1' });
    expect(await screen.findByTestId('report-input-seller')).toBeInTheDocument();
    expect(screen.getByTestId('report-input-state')).toBeInTheDocument();
    expect(screen.getByTestId('report-input-hsn')).toBeInTheDocument();
    expect(screen.getByTestId('report-input-rate')).toBeInTheDocument();
    expect(screen.queryByTestId('report-input-financial_year')).not.toBeInTheDocument();
    unmountT1();

    // T7: date_from, date_to, seller, mode (select)
    apiRequestSpy.mockResolvedValueOnce(SAMPLE_REGISTRY);
    const { unmount: unmountT7 } = renderModule({ initialPath: '/admin/report-center/T7' });
    const modeSelect = await screen.findByTestId('report-input-mode');
    expect(modeSelect.tagName).toBe('SELECT');
    expect(screen.getByTestId('report-input-seller')).toBeInTheDocument();
    unmountT7();

    // T10: date_from, date_to, financial_year
    apiRequestSpy.mockResolvedValueOnce(SAMPLE_REGISTRY);
    renderModule({ initialPath: '/admin/report-center/T10' });
    expect(await screen.findByTestId('report-input-financial_year')).toBeInTheDocument();
  });

  it('3. displays server validation errors under required date fields on 400', async () => {
    apiRequestSpy
      .mockResolvedValueOnce(SAMPLE_REGISTRY)
      .mockRejectedValueOnce({
        status: 400,
        data: {
          date_from: ['Required ISO date (YYYY-MM-DD).'],
          date_to: ['Required ISO date (YYYY-MM-DD).'],
        },
      });

    renderModule({ initialPath: '/admin/report-center/S1' });
    await screen.findByTestId('run-report-btn');

    fireEvent.click(screen.getByTestId('run-report-btn'));

    expect(await screen.findByTestId('report-field-error-date_from')).toHaveTextContent(
      'Required ISO date (YYYY-MM-DD).'
    );
    expect(screen.getByTestId('report-field-error-date_to')).toHaveTextContent(
      'Required ISO date (YYYY-MM-DD).'
    );
  });

  it('4. renders preview table with column groups, rows verbatim, totals verbatim, pagination, warnings, and no undefined/null', async () => {
    const page1Response = {
      key: 'T10',
      columns: [
        { key: 'month', label: 'Month', type: 'date' },
        { key: 'sales_tax_by_order_date', label: 'Sales Tax By Order Date', type: 'money' },
        { key: 'tcs_by_ledger_date', label: 'Tcs By Ledger Date', type: 'money' },
      ],
      column_groups: {
        'Sales tax (by order date)': ['sales_tax_by_order_date'],
        'TCS, TDS and fee GST (by ledger date)': ['tcs_by_ledger_date'],
      },
      rows: [
        {
          month: '2026-04-01',
          sales_tax_by_order_date: '180.50',
          tcs_by_ledger_date: null,
        },
      ],
      totals: {
        sales_tax_by_order_date: '360.75',
        tcs_by_ledger_date: '-12.00',
      },
      row_count: 52,
      page: 1,
      page_size: 50,
      generated_at: '2026-12-02T22:45:00+05:30',
      date_basis: 'Date basis: order date. Only orders that are paid are counted.',
      filters_applied: { date_from: ['2025-04-01'], date_to: ['2026-03-31'] },
      warnings: [
        'Returns and refunds are not netted in this report',
        'The date bases differ and these sections must not be added together.',
      ],
    };

    const page2Response = {
      ...page1Response,
      page: 2,
      rows: [
        {
          month: '2026-05-01',
          sales_tax_by_order_date: '180.25',
          tcs_by_ledger_date: '-12.00',
        },
      ],
    };

    apiRequestSpy
      .mockResolvedValueOnce(SAMPLE_REGISTRY)
      .mockResolvedValueOnce(page1Response)
      .mockResolvedValueOnce(page2Response);

    renderModule({ initialPath: '/admin/report-center/T10' });
    await screen.findByTestId('report-filter-form');

    fireEvent.change(screen.getByTestId('report-input-date_from'), {
      target: { value: '2025-04-01' },
    });
    fireEvent.change(screen.getByTestId('report-input-date_to'), {
      target: { value: '2026-03-31' },
    });
    fireEvent.click(screen.getByTestId('run-report-btn'));

    // Warnings panel displays every warning above the table
    const warningsPanel = await screen.findByTestId('report-warnings-panel');
    expect(warningsPanel).toHaveTextContent('Returns and refunds are not netted in this report');
    expect(warningsPanel).toHaveTextContent(
      'The date bases differ and these sections must not be added together.'
    );

    // Column groups, rows, totals, row count, generated_at verbatim
    expect(screen.getByTestId('report-column-groups-row')).toHaveTextContent(
      'Sales tax (by order date)'
    );
    expect(screen.getByTestId('report-row-0')).toHaveTextContent('2026-04-01');
    expect(screen.getByTestId('report-row-0')).toHaveTextContent('180.50');
    expect(screen.getByTestId('report-row-0')).not.toHaveTextContent('null');
    expect(screen.getByTestId('report-row-0')).not.toHaveTextContent('undefined');

    expect(screen.getByTestId('report-total-sales_tax_by_order_date')).toHaveTextContent('360.75');
    expect(screen.getByTestId('report-total-tcs_by_ledger_date')).toHaveTextContent('-12.00');
    expect(screen.getByTestId('report-row-count')).toHaveTextContent('Row count: 52');
    expect(screen.getByTestId('report-generated-at')).toHaveTextContent(
      'Generated at: 2026-12-02T22:45:00+05:30'
    );

    // Pagination Next -> page 2
    fireEvent.click(screen.getByTestId('report-next-page-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('report-row-0')).toHaveTextContent('2026-05-01');
    });
    expect(apiRequestSpy).toHaveBeenLastCalledWith(
      expect.stringContaining('page=2')
    );
  });

  it('5. shows "No rows for this selection." on empty rows while keeping warnings visible', async () => {
    apiRequestSpy
      .mockResolvedValueOnce(SAMPLE_REGISTRY)
      .mockResolvedValueOnce({
        key: 'T1',
        columns: SAMPLE_REGISTRY.reports[2].columns,
        column_groups: {},
        rows: [],
        totals: {},
        row_count: 0,
        page: 1,
        page_size: 50,
        generated_at: '2026-12-02T22:45:00+05:30',
        date_basis: 'Date basis: order date.',
        filters_applied: {},
        warnings: ['Returns and refunds are not netted in this report'],
      });

    renderModule({ initialPath: '/admin/report-center/T1' });
    await screen.findByTestId('report-filter-form');

    fireEvent.change(screen.getByTestId('report-input-date_from'), {
      target: { value: '2025-01-01' },
    });
    fireEvent.change(screen.getByTestId('report-input-date_to'), {
      target: { value: '2025-01-02' },
    });
    fireEvent.click(screen.getByTestId('run-report-btn'));

    expect(await screen.findByTestId('report-empty-rows')).toHaveTextContent(
      'No rows for this selection.'
    );
    expect(screen.getByTestId('report-warnings-panel')).toHaveTextContent(
      'Returns and refunds are not netted in this report'
    );
  });

  it('6. downloads CSV/Excel with Authorization header (no token in URL), uses server filename, shows 400 banner, and protects against double-click', async () => {
    apiModule.setTokens({ access: 'secret-admin-jwt', refresh: null });
    apiRequestSpy.mockResolvedValueOnce(SAMPLE_REGISTRY);

    const createObjectURLMock = vi.fn(() => 'blob:mock-report-url');
    const revokeObjectURLMock = vi.fn();
    global.URL.createObjectURL = createObjectURLMock;
    global.URL.revokeObjectURL = revokeObjectURLMock;

    let capturedDownloadFilename = '';
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName) => {
      const el = origCreateElement(tagName);
      if (tagName === 'a') {
        vi.spyOn(el, 'click').mockImplementation(() => {
          capturedDownloadFilename = el.download;
        });
      }
      return el;
    });

    // Controlled deferred promise for double-click protection test
    let resolveFetch;
    const fetchMock = vi.spyOn(global, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );

    renderModule({ initialPath: '/admin/report-center/S1' });
    await screen.findByTestId('report-filter-form');

    fireEvent.change(screen.getByTestId('report-input-date_from'), {
      target: { value: '2026-01-01' },
    });
    fireEvent.change(screen.getByTestId('report-input-date_to'), {
      target: { value: '2026-01-31' },
    });

    const csvBtn = screen.getByTestId('download-csv-btn');
    const xlsxBtn = screen.getByTestId('download-xlsx-btn');

    // Click CSV twice rapidly -> double-click protected
    fireEvent.click(csvBtn);
    expect(csvBtn).toBeDisabled();
    expect(xlsxBtn).toBeDisabled();
    fireEvent.click(csvBtn);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [requestedUrl, fetchInit] = fetchMock.mock.calls[0];
    expect(requestedUrl).toContain('/api/reports/center/S1/download/');
    expect(requestedUrl).toContain('date_from=2026-01-01');
    expect(requestedUrl).toContain('date_to=2026-01-31');
    expect(requestedUrl).toContain('group_by=day');
    expect(requestedUrl).toContain('format=csv');
    expect(requestedUrl).not.toContain('secret-admin-jwt');
    expect(fetchInit.headers.Authorization).toBe('Bearer secret-admin-jwt');

    resolveFetch({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="S1_2026-01-01_to_2026-01-31.csv"',
      }),
      blob: async () => new Blob(['\ufeffPeriod,Orders\n'], { type: 'text/csv' }),
    });

    await waitFor(() => {
      expect(csvBtn).not.toBeDisabled();
    });
    expect(capturedDownloadFilename).toBe('S1_2026-01-01_to_2026-01-31.csv');

    // Now test 400 error on Excel download (e.g. row cap exceeded)
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        date_to: 'Result exceeds REPORT_CENTER_MAX_ROWS (200000); narrow the range.',
      }),
    });

    fireEvent.click(xlsxBtn);
    expect(await screen.findByTestId('report-download-error')).toHaveTextContent(
      'Result exceeds REPORT_CENTER_MAX_ROWS (200000); narrow the range.'
    );
    expect(screen.getByTestId('report-field-error-date_to')).toHaveTextContent(
      'Result exceeds REPORT_CENTER_MAX_ROWS (200000); narrow the range.'
    );

    apiModule.clearTokens();
  });

  it('7. shows Download History link and paginated table ONLY to superusers', async () => {
    // Non-superuser staff admin does NOT see Download History button
    apiRequestSpy.mockResolvedValueOnce(SAMPLE_REGISTRY);
    const { unmount } = renderModule({
      initialPath: '/admin/report-center',
      user: { id: 51, username: 'regular_staff', role: 'admin', is_staff: true, is_superuser: false },
    });
    await screen.findByTestId('report-catalogue-page');
    expect(screen.queryByTestId('open-download-history-btn')).not.toBeInTheDocument();
    unmount();

    // Non-superuser visiting /downloads directly gets clear permission message
    apiRequestSpy.mockResolvedValueOnce(SAMPLE_REGISTRY);
    const { unmount: unmountDirect } = renderModule({
      initialPath: '/admin/report-center/downloads',
      user: { id: 51, username: 'regular_staff', role: 'admin', is_staff: true, is_superuser: false },
    });
    expect(await screen.findByTestId('download-history-forbidden')).toHaveTextContent(
      'Only superusers can view report download history.'
    );
    unmountDirect();

    // Superuser sees button, loads history table, and paginates
    apiRequestSpy.mockImplementation(async (url) => {
      if (url === '/api/reports/center/') return SAMPLE_REGISTRY;
      if (url === '/api/reports/center/downloads/') {
        return {
          count: 55,
          next: '/api/reports/center/downloads/?page=2',
          previous: null,
          results: [
            {
              id: 101,
              admin_id: 1,
              report_key: 'S1',
              format: 'csv',
              filters: { date_from: ['2026-01-01'], date_to: ['2026-01-31'] },
              row_count: 14,
              created_at: '2026-12-02T17:20:00Z',
            },
          ],
        };
      }
      if (url === '/api/reports/center/downloads/?page=2') {
        return {
          count: 55,
          next: null,
          previous: '/api/reports/center/downloads/',
          results: [
            {
              id: 102,
              admin_id: 1,
              report_key: 'T1',
              format: 'xlsx',
              filters: { date_from: ['2026-02-01'], date_to: ['2026-02-28'] },
              row_count: 8,
              created_at: '2026-12-02T17:25:00Z',
            },
          ],
        };
      }
      return {};
    });

    renderModule({
      initialPath: '/admin/report-center',
      user: { id: 1, username: 'root_admin', role: 'admin', is_staff: true, is_superuser: true },
    });
    const histBtn = await screen.findByTestId('open-download-history-btn');
    fireEvent.click(histBtn);

    const row101 = await screen.findByTestId('download-history-row-101');
    expect(row101).toHaveTextContent('Admin #1');
    expect(row101).toHaveTextContent('S1');
    expect(row101).toHaveTextContent('csv');
    expect(row101).toHaveTextContent('date_from: 2026-01-01 • date_to: 2026-01-31');
    expect(row101).toHaveTextContent('14');
    expect(row101).toHaveTextContent('2026-12-02T17:20:00Z');

    fireEvent.click(screen.getByTestId('history-next-btn'));
    expect(await screen.findByTestId('download-history-row-102')).toHaveTextContent('T1');
  });

  it('8. hides the Reports sidebar entry and Report Center area quietly on 404', async () => {
    // Report Center returns 404 -> sidebar hides Reports entry
    apiRequestSpy.mockImplementation(async (url) => {
      if (url === '/api/reports/center/') {
        throw { status: 404, data: { detail: 'Not found.' } };
      }
      return [];
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthContext.Provider
          value={{
            isLoggedIn: true,
            currentUser: { id: 1, username: 'admin', role: 'admin', is_staff: true },
            logout: vi.fn(),
          }}
        >
          <ToastProvider>
            <AdminSidebar searchQuery="" setSearchQuery={vi.fn()} isMobileOpen={false} />
          </ToastProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiRequestSpy).toHaveBeenCalledWith('/api/reports/center/');
    });
    expect(screen.queryByTestId('admin-nav-report-center')).not.toBeInTheDocument();
    unmount();

    // When registry returns 200 -> sidebar shows Reports entry
    apiRequestSpy.mockImplementation(async (url) => {
      if (url === '/api/reports/center/') return SAMPLE_REGISTRY;
      return [];
    });

    const { unmount: unmountVisible } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthContext.Provider
          value={{
            isLoggedIn: true,
            currentUser: { id: 1, username: 'admin', role: 'admin', is_staff: true },
            logout: vi.fn(),
          }}
        >
          <ToastProvider>
            <AdminSidebar searchQuery="" setSearchQuery={vi.fn()} isMobileOpen={false} />
          </ToastProvider>
        </AuthContext.Provider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('admin-nav-report-center')).toHaveTextContent('Reports');
    unmountVisible();

    // Module itself hides quietly (renders null) on 404
    apiRequestSpy.mockRejectedValueOnce({ status: 404, data: { detail: 'Not found.' } });
    const { container } = render(
      <MemoryRouter initialEntries={['/admin/report-center']}>
        <AuthContext.Provider
          value={{
            isLoggedIn: true,
            currentUser: { id: 1, username: 'admin', role: 'admin', is_staff: true },
            logout: vi.fn(),
          }}
        >
          <ReportCenterModule reportKey="" />
        </AuthContext.Provider>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(container).toBeEmptyDOMElement();
    });
  });

  it('9. handles 401 (logout + login redirect), 403 (clear message), and 5xx (banner with retry)', async () => {
    // 401 -> logout and navigate to /login
    const logoutMock = vi.fn().mockResolvedValue(undefined);
    apiRequestSpy.mockRejectedValueOnce({ status: 401, data: { detail: 'Token expired.' } });
    const { unmount: unmount401 } = renderModule({ logout: logoutMock });
    expect(await screen.findByTestId('login-page')).toBeInTheDocument();
    expect(logoutMock).toHaveBeenCalled();
    unmount401();

    // 403 -> calm permission banner
    apiRequestSpy.mockRejectedValueOnce({
      status: 403,
      data: { detail: 'Staff admin permission required.' },
    });
    const { unmount: unmount403 } = renderModule();
    expect(await screen.findByTestId('report-center-forbidden')).toHaveTextContent(
      'Staff admin permission required.'
    );
    unmount403();

    // 500 -> error banner with Retry that recovers
    apiRequestSpy
      .mockRejectedValueOnce({ status: 500, data: { detail: 'Database temporarily unavailable.' } })
      .mockResolvedValueOnce(SAMPLE_REGISTRY);
    renderModule();
    expect(await screen.findByTestId('report-center-load-error')).toHaveTextContent(
      'Database temporarily unavailable.'
    );
    fireEvent.click(screen.getByTestId('report-center-retry-btn'));
    expect(await screen.findByTestId('report-card-S1')).toBeInTheDocument();
  });

  it('10. enforces role isolation across customer, seller, warehouse_manager, non-staff, and anonymous users', () => {
    // Route registry rules
    for (const path of [
      '/admin/report-center',
      '/admin/report-center/S1',
      '/admin/report-center/downloads',
    ]) {
      expect(isRouteAllowedForRole(path, 'admin')).toBe(true);
      expect(isRouteAllowedForRole(path, 'customer')).toBe(false);
      expect(isRouteAllowedForRole(path, 'vendor')).toBe(false);
      expect(isRouteAllowedForRole(path, 'seller')).toBe(false);
      expect(isRouteAllowedForRole(path, 'warehouse_manager')).toBe(false);
    }

    // Anonymous -> redirected to /login by ProtectedRoute
    const { unmount: unmountAnon } = render(
      <MemoryRouter initialEntries={['/admin/report-center']}>
        <AuthContext.Provider value={{ isLoggedIn: false, currentUser: null, isLoading: false, isResolving: false }}>
          <Routes>
            <Route path="/login" element={<div data-testid="login-redirect">Login</div>} />
            <Route
              path="/admin/report-center"
              element={
                <ProtectedRoute>
                  <div data-testid="allowed-content">Allowed</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthContext.Provider>
      </MemoryRouter>
    );
    expect(screen.getByTestId('login-redirect')).toBeInTheDocument();
    unmountAnon();

    // Authenticated non-admin (e.g. customer / vendor / warehouse_manager) -> blocked by ProtectedRoute
    for (const role of ['customer', 'vendor', 'warehouse_manager']) {
      const { unmount } = render(
        <MemoryRouter initialEntries={['/admin/report-center/S1']}>
          <AuthContext.Provider
            value={{
              isLoggedIn: true,
              currentUser: { id: 9, username: `u_${role}`, role, is_staff: false },
              isLoading: false,
              isResolving: false,
            }}
          >
            <Routes>
              <Route
                path="/admin/report-center/:recordId"
                element={
                  <ProtectedRoute>
                    <div data-testid="allowed-content">Allowed</div>
                  </ProtectedRoute>
                }
              />
            </Routes>
          </AuthContext.Provider>
        </MemoryRouter>
      );
      expect(screen.queryByTestId('allowed-content')).not.toBeInTheDocument();
      unmount();
    }
  });
});
