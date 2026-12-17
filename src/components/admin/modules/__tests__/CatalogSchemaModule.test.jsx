import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CatalogSchemaModule from '../CatalogSchemaModule';
import { apiRequest } from '../../../../utils/api';
import { ToastProvider } from '../../../../context/ToastContext';

vi.mock('../../../../utils/api', () => ({
  apiRequest: vi.fn(),
  ApiError: class ApiError extends Error {
    constructor(message, status, data) {
      super(message);
      this.status = status;
      this.data = data;
    }
  }
}));

const mockCategories = [
  { id: 1, name: 'Electronics & Mobiles', slug: 'electronics-mobiles', parent: null, is_active: true, always_requires_review: false },
  { id: 2, name: 'Fashion & Apparel', slug: 'fashion-apparel', parent: null, is_active: true, always_requires_review: false }
];

const mockAttributes = [
  { id: 10, category: 1, attribute_name: 'Storage Capacity', field_type: 'dropdown', is_required: true, is_variation_capable: true, display_order: 1 },
  { id: 11, category: 1, attribute_name: 'RAM Size', field_type: 'dropdown', is_required: false, is_variation_capable: false, display_order: 2 }
];

const mockValues = [
  { id: 100, category_attribute: 10, value: '128 GB', display_order: 1 },
  { id: 101, category_attribute: 10, value: '256 GB', display_order: 2 }
];

function renderModule() {
  return render(
    <ToastProvider>
      <CatalogSchemaModule />
    </ToastProvider>
  );
}

describe('CatalogSchemaModule — Category, Attribute & Allowed Value Admin Governance Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiRequest.mockImplementation((url) => {
      if (url === '/api/products/admin/categories/') {
        return Promise.resolve(mockCategories);
      }
      if (url === '/api/products/admin/categories/1/attributes/') {
        return Promise.resolve(mockAttributes);
      }
      if (url === '/api/products/admin/category-attributes/10/values/') {
        return Promise.resolve(mockValues);
      }
      return Promise.reject(new Error('Unknown URL: ' + url));
    });
  });

  it('renders category list, attributes with is_variation_capable, and allowed values', async () => {
    renderModule();

    expect(await screen.findByText('Category & Schema Management')).toBeInTheDocument();
    expect(await screen.findByText('Electronics & Mobiles')).toBeInTheDocument();
    expect(screen.getByText('Fashion & Apparel')).toBeInTheDocument();

    expect(await screen.findByText('Storage Capacity')).toBeInTheDocument();
    expect(screen.getByText('Variation Capable')).toBeInTheDocument();

    expect(await screen.findByText('128 GB')).toBeInTheDocument();
    expect(screen.getByText('256 GB')).toBeInTheDocument();
  });

  it('handles category creation POST /api/products/admin/categories/', async () => {
    apiRequest.mockImplementation((url, options) => {
      if (options?.method === 'POST' && url === '/api/products/admin/categories/') {
        return Promise.resolve({
          id: 3,
          name: 'Home & Kitchen',
          slug: 'home-kitchen',
          parent: null,
          is_active: true,
          always_requires_review: false
        });
      }
      return Promise.resolve(mockCategories);
    });

    renderModule();

    const createBtn = await screen.findByRole('button', { name: /Create Category/i });
    fireEvent.click(createBtn);

    expect(await screen.findByText('Create New Category')).toBeInTheDocument();

    const nameInput = screen.getByPlaceholderText('e.g. Consumer Electronics');
    fireEvent.change(nameInput, { target: { value: 'Home & Kitchen' } });

    const saveBtn = screen.getByRole('button', { name: /Save Category/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        '/api/products/admin/categories/',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            name: 'Home & Kitchen',
            slug: 'home-kitchen',
            parent: null,
            is_active: true,
            always_requires_review: false
          })
        })
      );
    });
  });

  it('handles server 409 Conflict rejection when attempting to delete record in use by products', async () => {
    vi.spyOn(window, 'confirm').mockImplementation(() => true);

    apiRequest.mockImplementation((url, options) => {
      if (options?.method === 'DELETE' && url.includes('/api/products/admin/categories/1/')) {
        const error = new Error('Conflict');
        error.data = { detail: 'This catalog record is referenced by existing product data and cannot be deleted.' };
        error.status = 409;
        return Promise.reject(error);
      }
      if (url === '/api/products/admin/categories/') return Promise.resolve(mockCategories);
      if (url === '/api/products/admin/categories/1/attributes/') return Promise.resolve(mockAttributes);
      if (url === '/api/products/admin/category-attributes/10/values/') return Promise.resolve(mockValues);
      return Promise.reject(new Error('Unknown URL: ' + url));
    });

    renderModule();

    const deleteCatBtns = await screen.findAllByTitle(/Delete Category/i);
    fireEvent.click(deleteCatBtns[0]);

    expect(await screen.findByText('Deletion Protection Active')).toBeInTheDocument();
    expect(screen.getByText(/This catalog record is referenced by existing product data and cannot be deleted/i)).toBeInTheDocument();
  });

  it('shows full parent_path in category list and filters/sorts/excludes self and descendants in parent picker on edit', async () => {
    const deepAdminCategories = [
      { id: 1, name: "Men's Fashion", slug: 'mens-fashion', parent: null, parent_path: [], has_children: true, is_active: true, always_requires_review: false },
      { id: 2, name: "Men's Clothing", slug: 'mens-clothing', parent: 1, parent_path: [{ id: 1, name: "Men's Fashion", slug: 'mens-fashion' }], has_children: true, is_active: true, always_requires_review: false },
      { id: 3, name: 'Shirts', slug: 'mens-shirts', parent: 2, parent_path: [{ id: 1, name: "Men's Fashion", slug: 'mens-fashion' }, { id: 2, name: "Men's Clothing", slug: 'mens-clothing' }], has_children: true, is_active: true, always_requires_review: false },
      { id: 4, name: 'Casual Shirts', slug: 'mens-casual-shirts', parent: 3, parent_path: [{ id: 1, name: "Men's Fashion", slug: 'mens-fashion' }, { id: 2, name: "Men's Clothing", slug: 'mens-clothing' }, { id: 3, name: 'Shirts', slug: 'mens-shirts' }], has_children: false, is_active: true, always_requires_review: false },
      { id: 5, name: "Women's Fashion", slug: 'womens-fashion', parent: null, parent_path: [], has_children: false, is_active: true, always_requires_review: false },
      { id: 6, name: 'Electronics', slug: 'electronics', parent: null, parent_path: [], has_children: false, is_active: true, always_requires_review: false },
    ];

    apiRequest.mockImplementation((url) => {
      if (url === '/api/products/admin/categories/') return Promise.resolve(deepAdminCategories);
      if (url.includes('/attributes/')) return Promise.resolve([]);
      return Promise.resolve([]);
    });

    renderModule();

    expect(await screen.findByText("Men's Fashion › Men's Clothing › Shirts › Casual Shirts")).toBeInTheDocument();
    expect(screen.getAllByText('Has sub-categories').length).toBeGreaterThan(0);

    // Click Edit on "Men's Clothing" (sorted order: Electronics, Men's Fashion, Men's Fashion > Men's Clothing, ...)
    const editBtns = await screen.findAllByTitle('Edit Category');
    fireEvent.click(editBtns[2]);

    expect(await screen.findByText('Edit Category #2')).toBeInTheDocument();

    const parentSelect = screen.getByLabelText('Parent Category');
    const optionTexts = Array.from(parentSelect.querySelectorAll('option')).map((o) => o.textContent);

    // Keeps root & unrelated branches, excludes self (#2) and descendants (#3 Shirts, #4 Casual Shirts)
    expect(optionTexts).toContain('-- None (Root Category) --');
    expect(optionTexts).toContain("Men's Fashion");
    expect(optionTexts).toContain("Women's Fashion");
    expect(optionTexts).toContain('Electronics');
    expect(optionTexts).not.toContain("Men's Fashion › Men's Clothing");
    expect(optionTexts).not.toContain("Men's Fashion › Men's Clothing › Shirts");
    expect(optionTexts).not.toContain("Men's Fashion › Men's Clothing › Shirts › Casual Shirts");

    // Searchable parent picker filters options by full path (while retaining current parent selection)
    const parentSearch = screen.getByLabelText('Search parent category');
    fireEvent.change(parentSearch, { target: { value: 'women' } });
    const filteredTexts = Array.from(parentSelect.querySelectorAll('option')).map((o) => o.textContent);
    expect(filteredTexts).toContain("Women's Fashion");
    expect(filteredTexts).not.toContain('Electronics');
  });
});
