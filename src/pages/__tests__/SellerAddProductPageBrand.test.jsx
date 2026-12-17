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

  it('1. fixes hardcoded default: free-text brand starts blank, NOT "Apex Electronics Direct"', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint) => {
      if (endpoint.includes('/api/products/brands/')) return Promise.resolve([]);
      if (endpoint.includes('/api/products/vendor/')) return Promise.resolve([]);
      return Promise.resolve([]);
    });

    renderComponent();

    await waitFor(() => {
      const brandInput = screen.getByPlaceholderText('Enter brand name (e.g. Generic, Custom Brand)');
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
      return Promise.resolve([]);
    });

    renderComponent();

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
      if (endpoint.includes('/api/products/vendor/brand-requests/') && options?.method === 'POST') {
        return Promise.resolve({ id: 99, requested_name: 'Acme Brand', status: 'pending' });
      }
      return Promise.resolve([]);
    });

    renderComponent();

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

    await waitFor(() => {
      expect(screen.getByLabelText(/Official Brand Selection/i)).toBeTruthy();
    });

    // Fill required title and description so client validation passes
    const titleInput = screen.getByLabelText(/Product Listing Title/i);
    fireEvent.change(titleInput, { target: { value: 'Nike Air Max 2026' } });

    const descInput = screen.getByLabelText(/Comprehensive Product Description/i);
    fireEvent.change(descInput, { target: { value: 'High performance athletic shoes with full air cushioning.' } });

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

    // Create mode: defaults to first leaf (ID 4: Fashion > Men > Shirts > Linen Shirts)
    const r1 = renderComponent();
    await waitFor(() => {
      expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent(
        'Fashion › Men › Shirts › Linen Shirts (ID: 4)'
      );
    });
    r1.unmount();

    // Edit mode: highlights ID 6 (Women > Shirts) without colliding with Men > Shirts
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
      expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent('Women › Shirts (ID: 6)');
      expect(screen.getByRole('button', { name: /Shirts/i })).toHaveAttribute('aria-pressed', 'true');
    });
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
    });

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
});
