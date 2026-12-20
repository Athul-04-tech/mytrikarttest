import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { sortCategoriesByName } from '../categoryUtils';
import { resetCategoryTreeCache } from '../../hooks/useCategoryTree';
import ProductListingPage from '../../pages/ProductListingPage';
import CategoryPickerSection from '../../components/seller-add-product/CategoryPickerSection';
import { ToastProvider } from '../../context/ToastContext';
import { AuthProvider } from '../../context/AuthContext';
import { CartWishlistProvider } from '../../context/CartWishlistContext';
import * as apiModule from '../api';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

describe('Alphabetical Category Sorting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCategoryTreeCache();
  });

  it('1. sortCategoriesByName handles mixed case, numeric order ("Size 2" before "Size 10"), tie-breaks by id, and does not mutate input', () => {
    const input = [
      { id: 30, name: 'Size 10' },
      { id: 20, name: 'banana' },
      { id: 15, name: 'Apple' },
      { id: 5, name: 'Size 2' },
      { id: 2, name: 'Apple' },
    ];
    const snapshot = input.map((item) => ({ ...item }));

    const sorted = sortCategoriesByName(input);

    expect(sorted).not.toBe(input);
    expect(input).toEqual(snapshot);
    expect(sorted.map((c) => `${c.name}#${c.id}`)).toEqual([
      'Apple#2',
      'Apple#15',
      'banana#20',
      'Size 2#5',
      'Size 10#30',
    ]);
  });

  it('2. ProductListingPage renders Category, Subcategory, and Level 3 options in A-Z order with "All ..." first', async () => {
    const unsortedTree = [
      {
        id: 2,
        name: 'Zebra Goods',
        slug: 'zebra-goods',
        has_children: false,
        children: [],
      },
      {
        id: 1,
        name: 'Fashion',
        slug: 'fashion',
        has_children: true,
        children: [
          {
            id: 12,
            name: 'Women',
            slug: 'women',
            has_children: true,
            children: [],
          },
          {
            id: 11,
            name: 'Men',
            slug: 'men',
            has_children: true,
            children: [
              { id: 113, name: 'Trousers', slug: 'trousers', has_children: false, children: [] },
              { id: 111, name: 'Accessories', slug: 'accessories', has_children: false, children: [] },
              { id: 112, name: 'Shirts', slug: 'shirts', has_children: false, children: [] },
            ],
          },
        ],
      },
      {
        id: 3,
        name: 'Appliances',
        slug: 'appliances',
        has_children: false,
        children: [],
      },
    ];

    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint) => {
      if (endpoint === '/api/products/categories/') return Promise.resolve(unsortedTree);
      if (endpoint.startsWith('/api/products/published/')) return Promise.resolve([]);
      return Promise.resolve([]);
    });

    render(
      <MemoryRouter initialEntries={['/category/shirts']}>
        <ToastProvider>
          <AuthProvider>
            <CartWishlistProvider>
              <Routes>
                <Route path="/category/:categorySlug" element={<ProductListingPage isLoggedIn={false} />} />
              </Routes>
            </CartWishlistProvider>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('category-level-select-2')).toBeInTheDocument();
    });

    const getOptionLabels = (selectEl) =>
      within(selectEl)
        .getAllByRole('option')
        .map((opt) => opt.textContent);

    expect(getOptionLabels(screen.getByTestId('category-level-select-0'))).toEqual([
      'All Top-Level Categories',
      'Appliances',
      'Fashion',
      'Zebra Goods',
    ]);
    expect(getOptionLabels(screen.getByTestId('category-level-select-1'))).toEqual([
      'All in Fashion',
      'Men',
      'Women',
    ]);
    expect(getOptionLabels(screen.getByTestId('category-level-select-2'))).toEqual([
      'All in Men',
      'Accessories',
      'Shirts',
      'Trousers',
    ]);
  });

  it('3. CategoryPickerSection displays every drill-down level in A-Z order', () => {
    const unsortedTree = [
      {
        id: 20,
        name: 'Home & Living',
        slug: 'home-living',
        has_children: false,
        children: [],
      },
      {
        id: 10,
        name: 'Electronics',
        slug: 'electronics',
        has_children: true,
        children: [
          {
            id: 102,
            name: 'Mobiles',
            slug: 'mobiles',
            has_children: false,
            children: [],
          },
          {
            id: 101,
            name: 'Audio',
            slug: 'audio',
            has_children: true,
            children: [
              { id: 1012, name: 'Speakers', slug: 'speakers', has_children: false, children: [] },
              { id: 1011, name: 'Headphones', slug: 'headphones', has_children: false, children: [] },
            ],
          },
        ],
      },
      {
        id: 30,
        name: 'Beauty',
        slug: 'beauty',
        has_children: false,
        children: [],
      },
    ];

    render(
      <CategoryPickerSection
        selectedCategory={{ id: 1011, name: 'Headphones' }}
        onSelectCategory={vi.fn()}
        hasFilledAttributes={false}
        categoriesTree={unsortedTree}
      />
    );

    const level0 = screen.getByTestId('category-level-1');
    const level1 = screen.getByTestId('category-level-2');
    const level2 = screen.getByTestId('category-level-3');

    const getLabels = (container) =>
      within(container)
        .getAllByRole('button')
        .map((b) => b.textContent.replace(/Has sub-categories/g, '').replace(/›/g, '').trim());

    expect(getLabels(level0)).toEqual(['Beauty', 'Electronics', 'Home & Living']);
    expect(getLabels(level1)).toEqual(['Audio', 'Mobiles']);
    expect(getLabels(level2)).toEqual(['Headphones', 'Speakers']);
  });
});

