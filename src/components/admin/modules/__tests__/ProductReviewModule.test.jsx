import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ProductReviewModule from '../ProductReviewModule';
import * as apiModule from '../../../../utils/api';
import { ToastProvider } from '../../../../context/ToastContext';

vi.mock('../../../../utils/api', async () => {
  const actual = await vi.importActual('../../../../utils/api');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('ProductReviewModule Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = () => {
    return render(
      <ToastProvider>
        <ProductReviewModule />
      </ToastProvider>
    );
  };

  const mockPendingProducts = [
    {
      id: 101,
      name: 'Wireless Ergonomic Keyboard',
      slug: 'wireless-keyboard',
      description: 'High precision ergonomic mechanical keyboard.',
      status: 'pending_review',
      category_name: 'Electronics',
      official_brand_name: 'Logitech',
      vendor_business_name: 'Apex Electronics Direct',
      base_currency: 'INR',
      hsn_code: '84716060',
      variants: [
        { id: 1, sku_code: 'KB-BLK-101', price: '4999.00', stock_quantity: 25, attributes: { Color: 'Black' } }
      ],
      attribute_values: [
        { id: 10, attribute_name: 'Connectivity', selected_value: 'Bluetooth 5.2' }
      ],
      images: [
        { id: 5, image: 'http://127.0.0.1:8000/media/keyboard.jpg', is_primary: true }
      ]
    }
  ];

  it('1. Renders empty queue state when API returns empty array', async () => {
    apiModule.apiRequest.mockImplementation(async (url) => {
      if (url === '/api/products/admin/products/') return [];
      return {};
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Product Review Queue is Clear')).toBeTruthy();
    });
    expect(apiModule.apiRequest).toHaveBeenCalledWith('/api/products/admin/products/');
  });

  it('2. Renders pending product items from real API endpoint', async () => {
    apiModule.apiRequest.mockImplementation(async (url) => {
      if (url === '/api/products/admin/products/') return mockPendingProducts;
      return {};
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Wireless Ergonomic Keyboard')).toBeTruthy();
    });
    expect(screen.getByText('Apex Electronics Direct')).toBeTruthy();
    expect(screen.getByText('Electronics')).toBeTruthy();
    expect(screen.getByText('Brand: Logitech')).toBeTruthy();
  });

  it('3. Approves product when Approve button is clicked and removes it from queue', async () => {
    let currentList = [...mockPendingProducts];
    apiModule.apiRequest.mockImplementation(async (url, options) => {
      if (url === '/api/products/admin/products/') return currentList;
      if (url.includes('/review/')) {
        currentList = [];
        return { id: 101, status: 'published' };
      }
      return {};
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Wireless Ergonomic Keyboard')).toBeTruthy();
    });

    const approveBtn = screen.getByText('Approve Product');
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/admin/products/101/review/',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ action: 'approve' })
        })
      );
    });

    // Product should be removed from view
    await waitFor(() => {
      expect(screen.queryByText('Wireless Ergonomic Keyboard')).toBeNull();
      expect(screen.getByText('Product Review Queue is Clear')).toBeTruthy();
    });
  });

  it('4. Rejects product with mandatory reason and removes it from queue upon API response', async () => {
    let currentList = [...mockPendingProducts];
    apiModule.apiRequest.mockImplementation(async (url, options) => {
      if (url === '/api/products/admin/products/') return currentList;
      if (url.includes('/review/')) {
        currentList = [];
        return { id: 101, status: 'rejected', rejection_reason: 'Invalid HSN code' };
      }
      return {};
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Wireless Ergonomic Keyboard')).toBeTruthy();
    });

    // Open reject modal
    const rejectBtn = screen.getByText('Reject');
    fireEvent.click(rejectBtn);

    expect(screen.getByText('Reject Product Listing')).toBeTruthy();

    // Try submitting without reason (should show validation error)
    const confirmRejectBtn = screen.getByText('Confirm Rejection');
    fireEvent.click(confirmRejectBtn);

    expect(screen.getByText('Please enter a rejection reason.')).toBeTruthy();

    // Type valid reason and submit
    const textarea = screen.getByPlaceholderText(/Missing required brand authorization document/i);
    fireEvent.change(textarea, { target: { value: 'Invalid HSN code provided for keyboard category.' } });

    fireEvent.click(confirmRejectBtn);

    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/admin/products/101/review/',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            action: 'reject',
            reason: 'Invalid HSN code provided for keyboard category.'
          })
        })
      );
    });

    // Modal closes and item removed
    await waitFor(() => {
      expect(screen.queryByText('Wireless Ergonomic Keyboard')).toBeNull();
      expect(screen.getByText('Product Review Queue is Clear')).toBeTruthy();
    });
  });

  it('5. renders full category_path on pending and approved products with category_name fallback', async () => {
    const pendingWithPath = [
      {
        ...mockPendingProducts[0],
        id: 201,
        name: 'Oxford Shirt',
        category_name: 'Shirts',
        category_path: [
          { id: 10, name: "Men's Fashion", slug: 'mens-fashion' },
          { id: 20, name: "Men's Clothing", slug: 'mens-clothing' },
          { id: 30, name: 'Shirts', slug: 'mens-shirts' },
        ],
      },
      {
        ...mockPendingProducts[0],
        id: 202,
        name: 'Legacy Item',
        category_name: 'Legacy Cat',
      },
    ];
    const approvedWithPath = [
      {
        id: 301,
        name: 'Approved Linen Shirt',
        vendor_business_name: 'Linen Co',
        category_name: 'Linen Shirts',
        category_path: [
          { id: 10, name: "Men's Fashion", slug: 'mens-fashion' },
          { id: 20, name: "Men's Clothing", slug: 'mens-clothing' },
          { id: 30, name: 'Shirts', slug: 'mens-shirts' },
          { id: 40, name: 'Linen Shirts', slug: 'linen-shirts' },
        ],
        official_brand_name: 'Linen Brand',
        variants: [{ sku_code: 'LIN-1' }],
        is_active: true,
      },
    ];

    apiModule.apiRequest.mockImplementation(async (url) => {
      if (url === '/api/products/admin/products/') return pendingWithPath;
      if (url.startsWith('/api/products/admin/products/approved/')) return approvedWithPath;
      return [];
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText("Men's Fashion › Men's Clothing › Shirts")).toBeTruthy();
    });
    expect(screen.getByText('Legacy Cat')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Approved Products/i }));

    await waitFor(() => {
      expect(screen.getByText("Men's Fashion › Men's Clothing › Shirts › Linen Shirts")).toBeTruthy();
    });
  });

  it('6. shows Main category and Additional categories separately in expanded review and removes an extra via DELETE', async () => {
    const productWithExtras = {
      ...mockPendingProducts[0],
      id: 401,
      name: 'Ayurvedic Hair Oil',
      category_name: 'Ayurvedic Oil',
      category_path: [
        { id: 10, name: 'Beauty', slug: 'beauty' },
        { id: 11, name: 'Ayurvedic Oil', slug: 'ayurvedic-oil' },
      ],
      additional_categories: [
        {
          id: 22,
          name: 'Hair Oil',
          slug: 'hair-oil',
          path: [
            { id: 10, name: 'Beauty', slug: 'beauty' },
            { id: 22, name: 'Hair Oil', slug: 'hair-oil' },
          ],
        },
      ],
    };

    let currentList = [productWithExtras];
    apiModule.apiRequest.mockImplementation(async (url, opts) => {
      if (url === '/api/products/admin/products/') return currentList;
      if (url === '/api/products/admin/products/401/additional-categories/22/' && opts?.method === 'DELETE') {
        currentList = [{ ...productWithExtras, additional_categories: [] }];
        return { removed: true };
      }
      return [];
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Ayurvedic Hair Oil')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Review Details/i }));
    expect(screen.getByText('Main category')).toBeTruthy();
    expect(screen.getByText('Additional categories')).toBeTruthy();
    expect(screen.getByText('Beauty › Hair Oil')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByText('Remove Beauty › Hair Oil from this product?')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Remove' }));
    await waitFor(() => {
      expect(apiModule.apiRequest).toHaveBeenCalledWith(
        '/api/products/admin/products/401/additional-categories/22/',
        expect.objectContaining({ method: 'DELETE' })
      );
      expect(screen.queryByText('Beauty › Hair Oil')).toBeNull();
    });
  });
});
