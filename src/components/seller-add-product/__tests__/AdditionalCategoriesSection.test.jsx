import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SellerAddProductPage from '../../../pages/SellerAddProductPage';
import { SellerProductsProvider } from '../../../context/SellerProductsContext';
import * as apiModule from '../../../utils/api';

vi.mock('../../../utils/api', () => ({
  apiRequest: vi.fn(),
  ApiError: class ApiError extends Error {
    constructor(message, status, data) {
      super(message);
      this.status = status;
      this.data = data;
    }
  },
}));

const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
};

vi.mock('../../../context/ToastContext', () => ({
  useToast: () => mockToast,
}));

const TREE = [
  {
    id: 20,
    name: 'Personal Care',
    slug: 'personal-care',
    has_children: true,
    children: [
      { id: 201, name: 'Soap', slug: 'soap', has_children: false, children: [] },
      { id: 202, name: 'Lotion', slug: 'lotion', has_children: false, children: [] },
    ],
  },
  {
    id: 10,
    name: 'Beauty',
    slug: 'beauty',
    has_children: true,
    children: [
      {
        id: 101,
        name: 'Hair Care',
        slug: 'hair-care',
        has_children: true,
        children: [
          { id: 1002, name: 'Hair Shampoo', slug: 'hair-shampoo', has_children: false, children: [] },
          { id: 1001, name: 'Ayurvedic Shampoo', slug: 'ayurvedic-shampoo', has_children: false, children: [] },
        ],
      },
      { id: 102, name: 'Skin Care', slug: 'skin-care', has_children: false, children: [] },
    ],
  },
];

describe('AdditionalCategoriesSection ("Also show in (optional)") — Full Seller Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderCreate = () =>
    render(
      <MemoryRouter initialEntries={['/seller/products/new']}>
        <SellerProductsProvider>
          <Routes>
            <Route path="/seller/products/new" element={<SellerAddProductPage />} />
          </Routes>
        </SellerProductsProvider>
      </MemoryRouter>
    );

  it('1. hidden until main category is chosen; adds up to 3 extras (non-leaf allowed) A-Z, blocks 4th, excludes main/chosen, and removes when main switches to an extra', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint) => {
      if (endpoint === '/api/products/brands/') return Promise.resolve([]);
      if (endpoint === '/api/products/categories/') return Promise.resolve(TREE);
      if (endpoint.includes('/attributes/')) return Promise.resolve([]);
      return Promise.resolve([]);
    });

    renderCreate();

    // Hidden before main category is chosen
    expect(screen.queryByTestId('additional-categories-card')).not.toBeInTheDocument();

    // Choose main category: Ayurvedic Shampoo (1001)
    const mainSearch = await screen.findByPlaceholderText('Search your product type (e.g. Shirts, Headphones)');
    fireEvent.change(mainSearch, { target: { value: 'Ayurvedic' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Beauty › Hair Care › Ayurvedic Shampoo' }));

    // Card appears
    const extrasCard = await screen.findByTestId('additional-categories-card');
    expect(extrasCard).toBeInTheDocument();
    expect(
      within(extrasCard).getByText(/Add up to 3 more places where buyers can find this product/i)
    ).toBeInTheDocument();

    // 1st extra via search: main category (Ayurvedic Shampoo) is ignored; Hair Shampoo appears
    fireEvent.click(within(extrasCard).getByRole('button', { name: 'Add category' }));
    const extraSearch = within(extrasCard).getByPlaceholderText('Search extra category (any level)...');
    fireEvent.change(extraSearch, { target: { value: 'Shampoo' } });
    const searchResults = within(extrasCard).getByTestId('additional-category-search-results');
    expect(within(searchResults).queryByRole('button', { name: 'Beauty › Hair Care › Ayurvedic Shampoo' })).not.toBeInTheDocument();
    fireEvent.click(within(searchResults).getByRole('button', { name: 'Beauty › Hair Care › Hair Shampoo' }));

    expect(within(extrasCard).getByTestId('additional-categories-chips')).toHaveTextContent(
      'Beauty › Hair Care › Hair Shampoo'
    );

    // 2nd extra via browse (non-leaf "Beauty" is allowed!): verify A-Z order and disabled main/chosen
    fireEvent.click(within(extrasCard).getByRole('button', { name: 'Add category' }));
    const browse = within(extrasCard).getByTestId('additional-browse-inline');
    const col1 = within(browse).getByTestId('browse-column-1');
    expect(within(col1).getAllByRole('option').map((o) => o.textContent.trim())).toEqual([
      'Beauty',
      'Personal Care',
    ]);
    fireEvent.click(within(col1).getByRole('option', { name: 'Beauty' }));
    const addBtn = within(browse).getByRole('button', { name: 'Add' });
    expect(addBtn).toBeEnabled();

    // Also verify Ayurvedic Shampoo (main) and Hair Shampoo (already chosen) are disabled in column 3
    fireEvent.click(within(within(browse).getByTestId('browse-column-2')).getByRole('option', { name: 'Hair Care' }));
    const col3 = within(browse).getByTestId('browse-column-3');
    expect(within(col3).getByRole('option', { name: 'Ayurvedic Shampoo' })).toBeDisabled();
    expect(within(col3).getByRole('option', { name: 'Hair Shampoo' })).toBeDisabled();

    // Re-click Beauty to add it
    fireEvent.click(within(col1).getByRole('option', { name: 'Beauty' }));
    fireEvent.click(within(browse).getByRole('button', { name: 'Add' }));

    // 3rd extra via browse: Personal Care > Soap
    fireEvent.click(within(extrasCard).getByRole('button', { name: 'Add category' }));
    const browse2 = within(extrasCard).getByTestId('additional-browse-inline');
    fireEvent.click(within(within(browse2).getByTestId('browse-column-1')).getByRole('option', { name: 'Personal Care' }));
    fireEvent.click(within(within(browse2).getByTestId('browse-column-2')).getByRole('option', { name: 'Soap' }));
    fireEvent.click(within(browse2).getByRole('button', { name: 'Add' }));

    // 4th extra blocked ("Maximum 3")
    const maxBtn = within(extrasCard).getByRole('button', { name: 'Maximum 3' });
    expect(maxBtn).toBeDisabled();

    // Switch main category to Soap (which is currently an extra) -> Soap chip removed with notice
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const mainBrowse = screen.getByTestId('category-browse-inline');
    fireEvent.click(within(within(mainBrowse).getByTestId('browse-column-1')).getByRole('option', { name: 'Personal Care' }));
    fireEvent.click(within(within(mainBrowse).getByTestId('browse-column-2')).getByRole('option', { name: 'Soap' }));
    fireEvent.click(within(mainBrowse).getByRole('button', { name: 'Select this category' }));

    expect(within(extrasCard).getByText('Removed because it is now your main category.')).toBeInTheDocument();
    expect(within(extrasCard).queryByRole('button', { name: /Remove Personal Care › Soap/i })).not.toBeInTheDocument();
  });

  it('2. create sends additional_category_ids; edit prefills, removes chip, clears to [], surfaces field error and review notice', async () => {
    let patchPayloads = [];
    let postPayloads = [];
    let failWithFieldError = false;

    vi.mocked(apiModule.apiRequest).mockImplementation((endpoint, options) => {
      if (endpoint === '/api/products/brands/') return Promise.resolve([]);
      if (endpoint === '/api/products/categories/') return Promise.resolve(TREE);
      if (endpoint.includes('/attributes/') && (!options || !options.method)) return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/' && options?.method === 'POST') {
        postPayloads.push(JSON.parse(options.body));
        return Promise.resolve({ id: 70, name: 'Herbal Shampoo' });
      }
      if (endpoint === '/api/products/vendor/products/70/variants/' && options?.method === 'POST') {
        return Promise.resolve({ created: 1, variants: [{ id: 1 }] });
      }
      if (endpoint === '/api/products/vendor/products/71/detail/') {
        return Promise.resolve({
          id: 71,
          name: 'Published Shampoo',
          slug: 'published-shampoo',
          description: 'Clean hair.',
          category: 1001,
          category_name: 'Ayurvedic Shampoo',
          category_path: [
            { id: 10, name: 'Beauty', slug: 'beauty' },
            { id: 101, name: 'Hair Care', slug: 'hair-care' },
            { id: 1001, name: 'Ayurvedic Shampoo', slug: 'ayurvedic-shampoo' },
          ],
          additional_categories: [
            {
              id: 1002,
              name: 'Hair Shampoo',
              slug: 'hair-shampoo',
              path: [
                { id: 10, name: 'Beauty', slug: 'beauty' },
                { id: 101, name: 'Hair Care', slug: 'hair-care' },
                { id: 1002, name: 'Hair Shampoo', slug: 'hair-shampoo' },
              ],
            },
            {
              id: 10,
              name: 'Beauty',
              slug: 'beauty',
              path: [{ id: 10, name: 'Beauty', slug: 'beauty' }],
            },
          ],
          variants: [{ id: 501, attributes: {}, sku_code: 'SHAMP-1', price: '299.00', stock_quantity: 10 }],
          attribute_values: [],
        });
      }
      if (endpoint === '/api/products/vendor/products/71/images/') return Promise.resolve([]);
      if (endpoint === '/api/products/vendor/products/71/' && options?.method === 'PATCH') {
        if (failWithFieldError) {
          return Promise.reject(
            new apiModule.ApiError('Bad Request', 400, {
              additional_category_ids: ['You can select at most 3 additional categories.'],
            })
          );
        }
        patchPayloads.push(JSON.parse(options.body));
        return Promise.resolve({
          id: 71,
          status: 'pending_review',
          message: 'Product moved to pending review because a sensitive category was updated.',
        });
      }
      if (endpoint === '/api/products/vendor/products/71/variants/501/' && options?.method === 'PATCH') {
        return Promise.resolve([]);
      }
      return Promise.resolve([]);
    });

    // Create flow with 1 extra
    const r1 = renderCreate();
    const mainSearch = await screen.findByPlaceholderText('Search your product type (e.g. Shirts, Headphones)');
    fireEvent.change(mainSearch, { target: { value: 'Ayurvedic' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Beauty › Hair Care › Ayurvedic Shampoo' }));

    const extrasCard = await screen.findByTestId('additional-categories-card');
    fireEvent.click(within(extrasCard).getByRole('button', { name: 'Add category' }));
    fireEvent.change(within(extrasCard).getByPlaceholderText('Search extra category (any level)...'), {
      target: { value: 'Hair Shampoo' },
    });
    fireEvent.click(await within(extrasCard).findByRole('button', { name: 'Beauty › Hair Care › Hair Shampoo' }));

    fireEvent.change(screen.getByLabelText(/Product Listing Title/i), { target: { value: 'Herbal Shampoo' } });
    fireEvent.change(screen.getByLabelText(/Final Selling Price/i), { target: { value: '299' } });
    fireEvent.change(screen.getByLabelText(/Available Warehouse Stock/i), { target: { value: '10' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);

    await waitFor(() => {
      expect(postPayloads[0]?.additional_category_ids).toEqual([1002]);
    });
    r1.unmount();

    // Edit flow: prefills chips, removes 1 chip -> sends [10], then clears all -> sends [] + surfaces review notice, and surfaces 400 error
    render(
      <MemoryRouter initialEntries={['/seller/products/71/edit']}>
        <SellerProductsProvider>
          <Routes>
            <Route path="/seller/products/:id/edit" element={<SellerAddProductPage />} />
          </Routes>
        </SellerProductsProvider>
      </MemoryRouter>
    );

    const editExtras = await screen.findByTestId('additional-categories-card');
    await waitFor(() => {
      expect(within(editExtras).getByRole('button', { name: 'Remove Beauty › Hair Care › Hair Shampoo' })).toBeInTheDocument();
      expect(within(editExtras).getByRole('button', { name: 'Remove Beauty' })).toBeInTheDocument();
    });

    // Remove Hair Shampoo -> save sends [10] and shows review-moved info notice
    fireEvent.click(within(editExtras).getByRole('button', { name: 'Remove Beauty › Hair Care › Hair Shampoo' }));
    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);

    await waitFor(() => {
      expect(patchPayloads[0]?.additional_category_ids).toEqual([10]);
      expect(screen.getByTestId('review-info-notice')).toHaveTextContent(
        'Product moved to pending review because a sensitive category was updated.'
      );
    });

    // Remove last chip -> save sends []
    fireEvent.click(within(editExtras).getByRole('button', { name: 'Remove Beauty' }));
    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);
    await waitFor(() => {
      expect(patchPayloads[1]?.additional_category_ids).toEqual([]);
    });

    // Field error under card
    failWithFieldError = true;
    fireEvent.click(screen.getAllByRole('button', { name: /Save Draft/i })[0]);
    await waitFor(() => {
      expect(within(editExtras).getByRole('alert')).toHaveTextContent(
        'You can select at most 3 additional categories.'
      );
    });
  });
});

