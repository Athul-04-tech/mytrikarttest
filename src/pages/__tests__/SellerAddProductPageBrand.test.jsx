import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SellerAddProductPage from '../SellerAddProductPage';
import { SellerProductsProvider } from '../../context/SellerProductsContext';
import * as apiModule from '../../utils/api';

vi.mock('../../utils/api', () => ({
  apiRequest: vi.fn(),
  ApiError: class ApiError extends Error {
    constructor(message, status, data) {
      super(message);
      this.status = status;
      this.data = data;
    }
  }
}));

const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn()
};

vi.mock('../../context/ToastContext', () => ({
  useToast: () => mockToast
}));

describe('SellerAddProductPage — Official Brand Authorization & Governance Flow', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  const renderComponent = () => {
    return render(
      <MemoryRouter initialEntries={['/seller/products/new']}>
        <SellerProductsProvider>
          <Routes>
            <Route path="/seller/products/new" element={<SellerAddProductPage />} />
            <Route path="/seller/products/:id/edit" element={<SellerAddProductPage />} />
          </Routes>
        </SellerProductsProvider>
      </MemoryRouter>
    );
  };

  const chooseCategoryViaSearch = async (queryText, expectedOptionName) => {
    const searchInput = await screen.findByPlaceholderText('Search your product type (e.g. Shirts, Headphones)');
    fireEvent.change(searchInput, { target: { value: queryText } });
    const optionBtn = await screen.findByRole('button', { name: expectedOptionName });
    fireEvent.click(optionBtn);
  };

  it('1. fixes hardcoded default: free-text brand starts blank, NOT "Apex Electronics Direct"', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint) => {
      if (endpoint.includes('/api/products/brands/')) return Promise.resolve([]);
      if (endpoint.includes('/api/products/categories/')) return Promise.resolve([{ id: 99, name: 'General', children: [] }]);
      if (endpoint.includes('/api/products/vendor/')) return Promise.resolve([]);
      return Promise.resolve([]);
    });

    renderComponent();
    await chooseCategoryViaSearch('Gen', 'General');

    await waitFor(() => {
      const brandInput = screen.getByLabelText(/Free-Text Brand Name/i);
      expect(brandInput.value).toBe('');
      expect(brandInput.value).not.toBe('Apex Electronics Direct');
    });
  });

  it('2. fetches official brands from GET /api/products/brands/ and conditionally shows authorization upload box when selected', async () => {
    const mockBrands = [
      { id: 10, name: 'Nike' },
      { id: 20, name: 'Samsung' }
    ];

    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint) => {
      if (endpoint.includes('/api/products/brands/')) return Promise.resolve(mockBrands);
      if (endpoint.includes('/api/products/categories/')) return Promise.resolve([{ id: 99, name: 'General', children: [] }]);
      return Promise.resolve([]);
    });

    renderComponent();
    await chooseCategoryViaSearch('Gen', 'General');

    await waitFor(() => {
      expect(screen.getByText('Nike')).toBeTruthy();
      expect(screen.getByText('Samsung')).toBeTruthy();
    });

    // Upload box should be collapsed initially (no official brand selected)
    expect(screen.queryByText(/Brand Authorization Document/i)).toBeNull();

    // Select Nike
    const brandSelect = screen.getByLabelText(/Official Brand Selection/i);
    fireEvent.change(brandSelect, { target: { value: '10' } });

    await waitFor(() => {
      expect(screen.getByText(/Brand Authorization Document/i)).toBeTruthy();
      expect(screen.getByText(/authorized to sell this brand/i)).toBeTruthy();
      expect(screen.getByText(/Upload Authorization Document/i)).toBeTruthy();
    });
  });

  it('3. allows requesting a brand not on the list via governance modal submitting to POST /api/products/vendor/brand-requests/', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint, options) => {
      if (endpoint.includes('/api/products/brands/')) return Promise.resolve([]);
      if (endpoint.includes('/api/products/categories/')) return Promise.resolve([{ id: 99, name: 'General', children: [] }]);
      if (endpoint.includes('/api/products/vendor/brand-requests/') && options?.method === 'POST') {
        return Promise.resolve({ id: 99, requested_name: 'Acme Brand', status: 'pending' });
      }
      return Promise.resolve([]);
    });

    renderComponent();
    await chooseCategoryViaSearch('Gen', 'General');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Request Brand/i })).toBeTruthy();
    });

    // Click "Request Brand" button in Section 2
    const requestBrandBtn = screen.getByRole('button', { name: /Request Brand/i });
    fireEvent.click(requestBrandBtn);

    await waitFor(() => {
      expect(screen.getByText('Request New Official Brand')).toBeTruthy();
    });

    // Fill request form
    const nameInput = screen.getByLabelText(/Requested Official Brand Name/i);
    fireEvent.change(nameInput, { target: { value: 'Acme Brand' } });

    const submitBtn = screen.getByText('Submit to Admin Desk');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/vendor/brand-requests/',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            requested_name: 'Acme Brand',
            reason: 'Vendor catalog requirement for official distribution.'
          })
        })
      );
    });
  });

  it('4. surfaces brand_authorization field errors specifically on submit failure', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint, options) => {
      if (endpoint.includes('/api/products/brands/')) return Promise.resolve([{ id: 10, name: 'Nike' }]);
      if (endpoint.includes('/api/products/categories/')) return Promise.resolve([{ id: 99, name: 'General', attributes: [] }]);
      if (endpoint.includes('/attributes/')) return Promise.resolve([]);
      if (endpoint.includes('/submit/') && options?.method === 'POST') {
        return Promise.reject(
          new apiModule.ApiError('Bad Request', 400, {
            brand_authorization: ['An authorization document is required for an official brand.']
          })
        );
      }
      if (endpoint.includes('/api/products/vendor/products/') && options?.method === 'POST') {
        return Promise.resolve({ id: 50, name: 'Test Product' });
      }
      return Promise.resolve([]);
    });

    const { container } = renderComponent();
    await chooseCategoryViaSearch('Gen', 'General');

    await waitFor(() => {
      expect(screen.getByLabelText(/Official Brand Selection/i)).toBeTruthy();
    });

    // Fill required title and description so client validation passes
    const titleInput = screen.getByLabelText(/Product Listing Title/i);
    fireEvent.change(titleInput, { target: { value: 'Nike Air Max 2026' } });

    const descInput = screen.getByLabelText(/Comprehensive Product Description/i);
    fireEvent.change(descInput, { target: { value: 'High performance athletic shoes with full air cushioning.' } });

    fireEvent.change(screen.getByLabelText(/Final Selling Price/i), { target: { value: '4999' } });
    fireEvent.change(screen.getByLabelText(/Available Warehouse Stock/i), { target: { value: '10' } });

    // Select Nike official brand
    const brandSelect = screen.getByLabelText(/Official Brand Selection/i);
    fireEvent.change(brandSelect, { target: { value: '10' } });

    // Upload a doc so client-side brand auth validation passes
    const file = new File(['dummy doc content'], 'auth.pdf', { type: 'application/pdf' });
    const fileInput = container.querySelector('input[type="file"]');
    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [file] } });
    }

    // Click submit listing button
    const submitListingBtn = screen.getByText('Publish Listing to Catalog');
    fireEvent.click(submitListingBtn);

    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/vendor/products/50/submit/',
        expect.objectContaining({ method: 'POST' })
      );
      expect(mockToast.error).toHaveBeenCalledWith(
        "Submission Validation Error",
        "Brand Authorization Error: An authorization document is required for an official brand."
      );
      expect(screen.getByText(/Brand Authorization Error: An authorization document is required/i)).toBeTruthy();
    });
  });

  it('5. defaults to the first leaf category in a 4-level tree and highlights current category by ID in edit mode', async () => {
    const deepTree = [
      {
        id: 1,
        name: 'Fashion',
        slug: 'fashion',
        has_children: true,
        children: [
          {
            id: 2,
            name: 'Men',
            slug: 'men',
            has_children: true,
            children: [
              {
                id: 3,
                name: 'Shirts',
                slug: 'mens-shirts',
                has_children: true,
                children: [
                  { id: 4, name: 'Linen Shirts', slug: 'linen-shirts', has_children: false, children: [] },
                ],
              },
            ],
          },
        ],
      },
      {
        id: 5,
        name: 'Women',
        slug: 'women',
        has_children: true,
        children: [
          { id: 6, name: 'Shirts', slug: 'womens-shirts', has_children: false, children: [] },
        ],
      },
    ];

    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint) => {
      if (endpoint.includes('/api/products/brands/')) return Promise.resolve([]);
      if (endpoint === '/api/products/categories/') return Promise.resolve(deepTree);
      if (endpoint.includes('/attributes/')) return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/77/detail/') {
        return Promise.resolve({
          id: 77,
          name: 'Women Silk Shirt',
          slug: 'women-silk-shirt',
          category: 6,
          category_name: 'Shirts',
          category_path: [
            { id: 5, name: 'Women', slug: 'women' },
            { id: 6, name: 'Shirts', slug: 'womens-shirts' },
          ],
          variants: [],
          attribute_values: [],
        });
      }
      return Promise.resolve([]);
    });

    // Create mode: starts with NO selected category (State 1), hides dependent sections, blocks Save Draft & Publish
    const r1 = renderComponent();
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Search your product type (e.g. Shirts, Headphones)')).toBeInTheDocument();
    });
    expect(screen.getByTestId('choose-category-prompt')).toHaveTextContent('Choose a category to continue.');
    expect(screen.queryByLabelText(/Product Listing Title/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('checklist-category-pending')).toBeInTheDocument();

    // Save Draft & Publish blocked with no category and send no POST request
    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);
    expect(mockToast.error).toHaveBeenCalledWith('Category Required', 'Choose a category');
    fireEvent.click(screen.getByText('Publish Listing to Catalog'));
    expect(mockToast.error).toHaveBeenCalledWith('Category Required', 'Choose a category');
    expect(apiModule.apiRequest).not.toHaveBeenCalledWith('/api/products/vendor/products/', expect.anything());

    // Choosing a category via search loads attributes/schema and ticks Category & Schema checklist
    await chooseCategoryViaSearch('Linen', 'Fashion › Men › Shirts › Linen Shirts');
    await waitFor(() => {
      expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent(
        'Category: Fashion › Men › Shirts › Linen Shirts'
      );
      expect(screen.getByTestId('checklist-category-done')).toBeInTheDocument();
      expect(screen.getByLabelText(/Product Listing Title/i)).toBeInTheDocument();
    });
    expect(apiModule.apiRequest).toHaveBeenCalledWith('/api/products/categories/4/attributes/');
    r1.unmount();

    // Edit mode: shows Women > Shirts in State 2 and highlights ID 6 when Change is clicked
    render(
      <MemoryRouter initialEntries={['/seller/products/77/edit']}>
        <SellerProductsProvider>
          <Routes>
            <Route path="/seller/products/:id/edit" element={<SellerAddProductPage />} />
          </Routes>
        </SellerProductsProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent('Category: Women › Shirts');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const inlineBrowser = screen.getByTestId('category-browse-inline');
    expect(inlineBrowser.querySelector('[data-testid="browse-column-2"] [aria-selected="true"]')).toHaveTextContent('Shirts');
  });

  it('6. edit mode loads all published product fields (official_brand, brand_authorization, description, mrp, variants, dropdown & variation attributes, meta, images) and submits without re-uploading or wiping variants', async () => {
    const deepTree = [
      {
        id: 5,
        name: 'Women',
        slug: 'women',
        has_children: true,
        children: [
          { id: 6, name: 'Shirts', slug: 'womens-shirts', has_children: false, children: [] },
        ],
      },
    ];

    const categoryAttrs = [
      {
        id: 201,
        attribute_name: 'Fit',
        field_type: 'dropdown',
        is_required: true,
        is_variation_capable: false,
        allowed_values: [
          { id: 501, value: 'Regular' },
          { id: 502, value: 'Slim' },
        ],
      },
      {
        id: 202,
        attribute_name: 'Color',
        field_type: 'dropdown',
        is_required: true,
        is_variation_capable: true,
        allowed_values: [
          { id: 601, value: 'Black' },
          { id: 602, value: 'White' },
        ],
      },
    ];

    const publishedDetail = {
      id: 88,
      name: 'Nike Women Dri-FIT Shirt',
      slug: 'nike-women-dri-fit-shirt',
      description: 'Breathable athletic shirt engineered for daily training.',
      category: 6,
      category_name: 'Shirts',
      category_path: [
        { id: 5, name: 'Women', slug: 'women' },
        { id: 6, name: 'Shirts', slug: 'womens-shirts' },
      ],
      hsn_code: '62063000',
      meta_title: 'Nike Dri-FIT Shirt | MytriKart',
      meta_description: 'Buy official Nike Dri-FIT shirt.',
      shipping_override_enabled: true,
      refund_warranty_override_enabled: false,
      official_brand: 10,
      official_brand_name: 'Nike',
      brand_authorization: {
        id: 901,
        document: 'http://127.0.0.1:8000/api/products/admin/products/88/brand-authorization/',
        uploaded_at: '2026-12-10T10:00:00Z',
      },
      brand_authorization_access_url: 'http://127.0.0.1:8000/api/products/admin/products/88/brand-authorization/',
      attribute_values: [
        {
          id: 701,
          category_attribute: 201,
          attribute_name: 'Fit',
          value: 501,
          value_name: 'Regular',
          raw_value: '',
        },
      ],
      variants: [
        {
          id: 301,
          attributes: { Color: 'Black' },
          sku_code: 'NIKE-BLK-S',
          price: '2499.00',
          mrp: '3499.00',
          stock_quantity: 12,
          is_active: true,
        },
        {
          id: 302,
          attributes: { Color: 'White' },
          sku_code: 'NIKE-WHT-S',
          price: '2599.00',
          mrp: '3599.00',
          stock_quantity: 8,
          is_active: true,
        },
      ],
    };

    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint, options) => {
      if (endpoint === '/api/products/brands/') return Promise.resolve([{ id: 10, name: 'Nike' }]);
      if (endpoint === '/api/products/categories/') return Promise.resolve(deepTree);
      if (endpoint === '/api/products/categories/6/attributes/') return Promise.resolve(categoryAttrs);
      if (endpoint === '/api/products/vendor/products/88/detail/') return Promise.resolve(publishedDetail);
      if (endpoint === '/api/products/vendor/products/88/images/') {
        return Promise.resolve([{ id: 801, image: '/media/nike-shirt.jpg', is_primary: true }]);
      }
      if (endpoint === '/api/products/vendor/products/88/' && options?.method === 'PATCH') {
        return Promise.resolve({ id: 88, name: publishedDetail.name });
      }
      if (endpoint === '/api/products/vendor/products/88/attributes/' && options?.method === 'POST') {
        return Promise.resolve({ updated: 1 });
      }
      if (endpoint.startsWith('/api/products/vendor/products/88/variants/') && options?.method === 'PATCH') {
        return Promise.resolve([]);
      }
      if (endpoint === '/api/products/vendor/products/88/submit/' && options?.method === 'POST') {
        return Promise.resolve({ id: 88, status: 'pending_review' });
      }
      return Promise.resolve([]);
    });

    render(
      <MemoryRouter initialEntries={['/seller/products/88/edit']}>
        <SellerProductsProvider>
          <Routes>
            <Route path="/seller/products/:id/edit" element={<SellerAddProductPage />} />
            <Route path="/seller/products" element={<div>Seller Products List</div>} />
          </Routes>
        </SellerProductsProvider>
      </MemoryRouter>
    );

    // Wait for product + variants + attributes + variation seeding to finish loading
    await waitFor(() => {
      expect(screen.getAllByDisplayValue('NIKE-WHT-S').length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: 'Regular' }).className).toContain('bg-[#FA661C]');
      expect(screen.getByRole('button', { name: 'Black' }).className).toContain('bg-[#FA661C]');
    }, { timeout: 5000 });

    // 1. Core fields & SEO & HSN
    expect(screen.getByLabelText(/Product Listing Title/i)).toHaveValue('Nike Women Dri-FIT Shirt');
    expect(screen.getByLabelText(/Comprehensive Product Description/i)).toHaveValue(
      'Breathable athletic shirt engineered for daily training.'
    );
    expect(screen.getByLabelText(/Statutory HSN/i)).toHaveValue('62063000');
    expect(screen.getByLabelText(/^Meta Title$/i)).toHaveValue('Nike Dri-FIT Shirt | MytriKart');
    expect(screen.getByLabelText(/^Meta Description$/i)).toHaveValue('Buy official Nike Dri-FIT shirt.');

    // 2. Official Brand & Free-Text Brand
    expect(screen.getByLabelText(/Official Brand Selection/i)).toHaveValue('10');
    expect(screen.getByLabelText(/Free-Text Brand Name/i)).toHaveValue('Nike');

    // 3. Brand Authorization Document mapped & viewable without re-upload
    expect(screen.getByText('Authorization Document Added')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View Document/i })).toHaveAttribute(
      'href',
      'http://127.0.0.1:8000/api/products/admin/products/88/brand-authorization/'
    );

    // 4. Dropdown attribute selected (Regular) & Variation attributes seeded (Black, White)
    expect(screen.getByRole('button', { name: 'Regular' }).className).toContain('bg-[#FA661C]');
    expect(screen.getByRole('button', { name: 'Black' }).className).toContain('bg-[#FA661C]');
    expect(screen.getByRole('button', { name: 'White' }).className).toContain('bg-[#FA661C]');

    // 5. Variants NOT wiped & MRP/price/stock preserved
    expect(screen.getByText('2 Combinations Generated')).toBeInTheDocument();
    expect(screen.getAllByDisplayValue('NIKE-BLK-S').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('NIKE-WHT-S').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('3499.00').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('3599.00').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('2499.00').length).toBeGreaterThan(0);
    expect(screen.getAllByDisplayValue('2599.00').length).toBeGreaterThan(0);

    // 6. Submit passes without re-uploading brand authorization and without creating duplicate variants
    fireEvent.click(screen.getByText('Publish Listing to Catalog'));

    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/vendor/products/88/submit/',
        expect.objectContaining({ method: 'POST' })
      );
    });

    // Must NOT re-upload brand auth or POST new variants
    expect(apiModule.apiRequest).not.toHaveBeenCalledWith(
      '/api/products/vendor/products/88/brand-authorization/',
      expect.anything()
    );
    expect(apiModule.apiRequest).not.toHaveBeenCalledWith(
      '/api/products/vendor/products/88/variants/',
      expect.objectContaining({ method: 'POST' })
    );

    // Must PATCH existing variants by ID and send Fit dropdown by value_id
    expect(apiModule.apiRequest).toHaveBeenCalledWith(
      '/api/products/vendor/products/88/variants/301/',
      expect.objectContaining({ method: 'PATCH' })
    );
    expect(apiModule.apiRequest).toHaveBeenCalledWith(
      '/api/products/vendor/products/88/variants/302/',
      expect.objectContaining({ method: 'PATCH' })
    );
    expect(apiModule.apiRequest).toHaveBeenCalledWith(
      '/api/products/vendor/products/88/attributes/',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify([{ category_attribute_id: 201, value_id: 501 }]),
      })
    );
  });

  it('7. create flow with no variation attributes sends base-variant POST on Save Draft and Submit', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint, options) => {
      if (endpoint === '/api/products/brands/') return Promise.resolve([]);
      if (endpoint === '/api/products/categories/') return Promise.resolve([{ id: 10, name: 'Mobiles', slug: 'mobiles', children: [] }]);
      if (endpoint === '/api/products/categories/10/attributes/') return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/' && options?.method === 'POST') {
        return Promise.resolve({ id: 55, name: 'Galaxy S26' });
      }
      if (endpoint === '/api/products/vendor/products/55/variants/' && options?.method === 'POST') {
        return Promise.resolve({
          created: 1,
          variants: [{ id: 901, attributes: {}, sku_code: 'GAL-S26', price: '79999.00', mrp: '89999.00', stock_quantity: 5, is_active: true }],
        });
      }
      if (endpoint === '/api/products/vendor/products/55/variants/901/' && options?.method === 'PATCH') {
        return Promise.resolve([]);
      }
      if (endpoint === '/api/products/vendor/products/55/' && options?.method === 'PATCH') {
        return Promise.resolve({ id: 55, name: 'Galaxy S26' });
      }
      if (endpoint === '/api/products/vendor/products/55/submit/' && options?.method === 'POST') {
        return Promise.resolve({ id: 55, status: 'pending_review' });
      }
      return Promise.resolve([]);
    });

    renderComponent();
    await chooseCategoryViaSearch('Mob', 'Mobiles');

    await waitFor(() => {
      expect(screen.getByLabelText(/Product Listing Title/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Product Listing Title/i), { target: { value: 'Galaxy S26' } });
    fireEvent.change(screen.getByLabelText(/Free-Text Brand Name/i), { target: { value: 'Samsung' } });
    fireEvent.change(screen.getByLabelText(/Master Base SKU/i), { target: { value: 'GAL-S26' } });
    fireEvent.change(screen.getByLabelText(/Maximum Retail Price/i), { target: { value: '89999' } });
    fireEvent.change(screen.getByLabelText(/Final Selling Price/i), { target: { value: '79999' } });
    fireEvent.change(screen.getByLabelText(/Available Warehouse Stock/i), { target: { value: '5' } });

    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);

    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/vendor/products/55/variants/',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            attribute_value_map: {},
            base_price: 79999,
            base_stock: 5,
            base_sku: 'GAL-S26',
            base_mrp: 89999,
          }),
        })
      );
      expect(mockToast.success).toHaveBeenCalledWith('Draft Saved to Catalog', 'Product draft #55 saved successfully.');
    });
  });

  it('8. edit mode with one base variant loads single price/stock/MRP/SKU and PATCHes by id without POSTing', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint, options) => {
      if (endpoint === '/api/products/brands/') return Promise.resolve([{ id: 10, name: 'Samsung' }]);
      if (endpoint === '/api/products/categories/') return Promise.resolve([{ id: 10, name: 'Mobiles', slug: 'mobiles', children: [] }]);
      if (endpoint === '/api/products/categories/10/attributes/') return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/4/detail/') {
        return Promise.resolve({
          id: 4,
          name: 'Samsung Galaxy S26',
          slug: 'samsung-galaxy-s26',
          description: 'Flagship phone.',
          category: 10,
          category_name: 'Mobiles',
          hsn_code: '85171300',
          official_brand: 10,
          official_brand_name: 'Samsung',
          brand_authorization: { id: 1, document: 'http://127.0.0.1:8000/auth.pdf' },
          attribute_values: [],
          variants: [
            { id: 401, attributes: {}, sku_code: 'S26-BASE', price: '74999.00', mrp: '79999.00', stock_quantity: 10, is_active: true },
          ],
        });
      }
      if (endpoint === '/api/products/vendor/products/4/images/') return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/4/' && options?.method === 'PATCH') return Promise.resolve({ id: 4 });
      if (endpoint === '/api/products/vendor/products/4/variants/401/' && options?.method === 'PATCH') return Promise.resolve([]);
      return Promise.resolve([]);
    });

    render(
      <MemoryRouter initialEntries={['/seller/products/4/edit']}>
        <SellerProductsProvider>
          <Routes>
            <Route path="/seller/products/:id/edit" element={<SellerAddProductPage />} />
          </Routes>
        </SellerProductsProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Final Selling Price/i)).toHaveValue(74999);
    });
    expect(screen.getByLabelText(/Maximum Retail Price/i)).toHaveValue(79999);
    expect(screen.getByLabelText(/Available Warehouse Stock/i)).toHaveValue(10);
    expect(screen.getByLabelText(/Master Base SKU/i)).toHaveValue('S26-BASE');

    fireEvent.change(screen.getByLabelText(/Final Selling Price/i), { target: { value: '72999' } });
    fireEvent.change(screen.getByLabelText(/Available Warehouse Stock/i), { target: { value: '0' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);

    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/vendor/products/4/variants/401/',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            price: 72999,
            mrp: 79999,
            stock_quantity: 0,
            sku_code: 'S26-BASE',
            is_active: true,
          }),
        })
      );
    });
    expect(apiModule.apiRequest).not.toHaveBeenCalledWith(
      '/api/products/vendor/products/4/variants/',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('9. edit mode with zero variants creates the base variant on Save Draft', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint, options) => {
      if (endpoint === '/api/products/brands/') return Promise.resolve([{ id: 10, name: 'Samsung' }]);
      if (endpoint === '/api/products/categories/') return Promise.resolve([{ id: 10, name: 'Mobiles', slug: 'mobiles', children: [] }]);
      if (endpoint === '/api/products/categories/10/attributes/') return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/4/detail/') {
        return Promise.resolve({
          id: 4,
          name: 'Samsung Galaxy S26',
          slug: 'samsung-galaxy-s26',
          description: 'Flagship phone.',
          category: 10,
          category_name: 'Mobiles',
          hsn_code: '85171300',
          official_brand: 10,
          official_brand_name: 'Samsung',
          brand_authorization: { id: 1, document: 'http://127.0.0.1:8000/auth.pdf' },
          attribute_values: [],
          variants: [],
        });
      }
      if (endpoint === '/api/products/vendor/products/4/images/') return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/4/' && options?.method === 'PATCH') return Promise.resolve({ id: 4 });
      if (endpoint === '/api/products/vendor/products/4/variants/' && options?.method === 'POST') {
        return Promise.resolve({ created: 1, variants: [{ id: 402, sku_code: 'samsung-galaxy-s26-default', price: '75000.00', stock_quantity: 8 }] });
      }
      return Promise.resolve([]);
    });

    render(
      <MemoryRouter initialEntries={['/seller/products/4/edit']}>
        <SellerProductsProvider>
          <Routes>
            <Route path="/seller/products/:id/edit" element={<SellerAddProductPage />} />
          </Routes>
        </SellerProductsProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Product Listing Title/i)).toHaveValue('Samsung Galaxy S26');
    });

    fireEvent.change(screen.getByLabelText(/Final Selling Price/i), { target: { value: '75000' } });
    fireEvent.change(screen.getByLabelText(/Available Warehouse Stock/i), { target: { value: '8' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);

    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/vendor/products/4/variants/',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            attribute_value_map: {},
            base_price: 75000,
            base_stock: 8,
          }),
        })
      );
      expect(mockToast.success).toHaveBeenCalledWith('Draft Saved to Catalog', 'Product draft #4 saved successfully.');
    });
  });

  it('10. validation blocks Submit when selling price is 0 or empty, or MRP < price; failed variant call shows error and no success', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint, options) => {
      if (endpoint === '/api/products/brands/') return Promise.resolve([]);
      if (endpoint === '/api/products/categories/') return Promise.resolve([{ id: 10, name: 'Mobiles', slug: 'mobiles', children: [] }]);
      if (endpoint === '/api/products/categories/10/attributes/') return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/' && options?.method === 'POST') {
        return Promise.resolve({ id: 56, name: 'Test Item' });
      }
      if (endpoint === '/api/products/vendor/products/56/variants/' && options?.method === 'POST') {
        return Promise.reject(new apiModule.ApiError('Bad Request', 400, { detail: 'Variant creation rejected.' }));
      }
      return Promise.resolve([]);
    });

    const { container } = renderComponent();
    await chooseCategoryViaSearch('Mob', 'Mobiles');
    await waitFor(() => {
      expect(screen.getByLabelText(/Product Listing Title/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Product Listing Title/i), { target: { value: 'Test Item' } });
    fireEvent.change(screen.getByLabelText(/Free-Text Brand Name/i), { target: { value: 'Generic' } });
    fireEvent.change(screen.getByLabelText(/Comprehensive Product Description/i), { target: { value: 'Full description here.' } });
    const fileInput = container.querySelector('input[type="file"]');
    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [new File(['x'], 'doc.pdf', { type: 'application/pdf' })] } });
    }

    // Empty price blocks submit
    fireEvent.click(screen.getByText('Publish Listing to Catalog'));
    expect(mockToast.error).toHaveBeenCalledWith('Incomplete Listing', 'Selling Price must be greater than 0');
    expect(apiModule.apiRequest).not.toHaveBeenCalledWith('/api/products/vendor/products/', expect.objectContaining({ method: 'POST' }));

    // Price 0 blocks submit
    fireEvent.change(screen.getByLabelText(/Final Selling Price/i), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText(/Available Warehouse Stock/i), { target: { value: '0' } });
    fireEvent.click(screen.getByText('Publish Listing to Catalog'));
    expect(mockToast.error).toHaveBeenCalledWith('Incomplete Listing', 'Selling Price must be greater than 0');

    // MRP < price blocks submit
    fireEvent.change(screen.getByLabelText(/Final Selling Price/i), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText(/Maximum Retail Price/i), { target: { value: '400' } });
    fireEvent.click(screen.getByText('Publish Listing to Catalog'));
    expect(mockToast.error).toHaveBeenCalledWith('Incomplete Listing', 'MRP must be non-negative and at least the selling price.');

    // Valid price & stock -> Save Draft triggers variant POST failure -> shows error and NO success toast
    fireEvent.change(screen.getByLabelText(/Maximum Retail Price/i), { target: { value: '600' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);

    await waitFor(() => {
      expect(mockToast.error).toHaveBeenCalledWith('Draft Save Failed', 'detail: Variant creation rejected.');
    });
    expect(mockToast.success).not.toHaveBeenCalledWith('Draft Saved to Catalog', expect.anything());
  });
});
