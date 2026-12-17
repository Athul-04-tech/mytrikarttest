import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import ProductListingPage from '../ProductListingPage';
import { CartWishlistProvider } from '../../context/CartWishlistContext';
import { ToastProvider } from '../../context/ToastContext';
import { AuthProvider } from '../../context/AuthContext';
import * as apiModule from '../../utils/api';

vi.mock('../../utils/api', async () => {
  const actual = await vi.importActual('../../utils/api');
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

const mockCategories = [
  {
    id: 1,
    name: 'Electronics',
    slug: 'electronics',
    children: [
      {
        id: 2,
        name: 'Computers',
        slug: 'computers',
        children: [
          { id: 3, name: 'Laptops', slug: 'laptops', children: [] }
        ]
      }
    ]
  },
  {
    id: 4,
    name: 'Fashion',
    slug: 'fashion',
    children: []
  }
];

const createMockProducts = (count = 15) => {
  const list = [];
  for (let i = 1; i <= count; i++) {
    const isElectronics = i <= 13;
    const isLaptop = i <= 5;
    list.push({
      id: 100 + i,
      name: `Product ${i} ${isLaptop ? 'Laptop' : isElectronics ? 'Gadget' : 'Shirt'}`,
      slug: `product-${i}`,
      category: isLaptop ? 3 : isElectronics ? 1 : 4,
      category_name: isLaptop ? 'Laptops' : isElectronics ? 'Electronics' : 'Fashion',
      images: [],
      variants: [
        {
          id: 200 + i,
          price: (i * 100).toFixed(2),
          mrp: (i * 120).toFixed(2),
          discount_percentage: '16.67',
          stock_quantity: 10,
          currency: 'INR'
        }
      ],
      average_rating: 4.5,
      review_count: i
    });
  }
  return list;
};

const mockProducts = createMockProducts(15);

describe('ProductListingPage Dedicated Product Listing', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(apiModule.apiRequest).mockImplementation(async (endpoint) => {
      if (endpoint === '/api/products/categories/') {
        return mockCategories;
      }
      if (endpoint.startsWith('/api/products/published/')) {
        const url = new URL(endpoint, 'http://localhost');
        const searchQuery = url.searchParams.get('search');
        if (searchQuery) {
          return mockProducts.filter((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase()));
        }
        return mockProducts;
      }
      if (endpoint === '/api/customers/wishlist/') {
        return [];
      }
      if (endpoint === '/api/customers/cart/count/' || endpoint === '/api/customers/wishlist/count/') {
        return { count: 0 };
      }
      if (endpoint === '/api/accounts/me/') {
        return { id: 1, role: 'customer', email: 'test@example.com' };
      }
      return [];
    });
  });

  const renderComponent = (initialRoute = '/products') => {
    return render(
      <MemoryRouter initialEntries={[initialRoute]}>
        <ToastProvider>
          <AuthProvider>
            <CartWishlistProvider>
              <Routes>
                <Route path="/products" element={<ProductListingPage />} />
                <Route path="/category/:categorySlug" element={<ProductListingPage />} />
              </Routes>
            </CartWishlistProvider>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );
  };

  it('renders all published products on /products with pagination', async () => {
    renderComponent('/products');

    expect(await screen.findByText('Product 1 Laptop')).toBeInTheDocument();
    expect(screen.getAllByText(/All Marketplace Products/i)[0]).toBeDefined();

    // Should show page 1 items (12 per page)
    expect(screen.getByText('Product 12 Gadget')).toBeDefined();
    expect(screen.queryByText('Product 13 Gadget')).toBeNull();

    // Check pagination count info
    expect(screen.getAllByText(/15/i)[0]).toBeDefined();
    const nextBtn = screen.getByRole('button', { name: /Next Page/i });
    fireEvent.click(nextBtn);

    // Page 2 items should load
    expect(await screen.findByText('Product 13 Gadget')).toBeInTheDocument();
    expect(screen.queryByText('Product 1 Laptop')).toBeNull();
  });

  it('includes subcategory descendant products when filtering by top-level category', async () => {
    renderComponent('/category/electronics');

    // Laptop product (category 3, sub-descendant of Electronics category 1) should be included!
    expect(await screen.findByText('Product 1 Laptop')).toBeInTheDocument();
    expect(screen.getAllByText(/Electronics/i)[0]).toBeDefined();

    // Fashion item (category 4) should NOT be included
    expect(screen.queryByText('Product 14 Shirt')).toBeNull();
  });

  it('filters by subcategory query param ?sub=laptops', async () => {
    renderComponent('/category/electronics?sub=laptops');

    expect(await screen.findByText('Product 1 Laptop')).toBeInTheDocument();

    // Gadget items (category 1, but not under laptops category 3) should be filtered out
    expect(screen.queryByText('Product 6 Gadget')).toBeNull();
  });

  it('displays empty state when no products match category', async () => {
    vi.mocked(apiModule.apiRequest).mockImplementation(async (endpoint) => {
      if (endpoint === '/api/products/categories/') return mockCategories;
      if (endpoint.startsWith('/api/products/published/')) return [];
      return [];
    });

    renderComponent('/category/fashion');

    await waitFor(() => {
      expect(screen.getByText('No products found in this category')).toBeDefined();
    });

    expect(screen.getByRole('button', { name: /Browse All Marketplace Products/i })).toBeDefined();
  });

  it('fetches and displays search results when ?search=query is present', async () => {
    renderComponent('/products?search=Laptop');

    await waitFor(() => {
      expect(screen.getByText('Search results for "Laptop"')).toBeDefined();
    });

    expect(screen.getByText('Product 1 Laptop')).toBeDefined();
    expect(screen.getByText('Search: "Laptop"')).toBeDefined();
    expect(screen.queryByText('Product 6 Gadget')).toBeNull();
  });

  it('displays genuine empty state when search yields no matches', async () => {
    renderComponent('/products?search=NonExistentQueryXYZ');

    await waitFor(() => {
      expect(screen.getByText('No products found for "NonExistentQueryXYZ"')).toBeDefined();
    });

    expect(screen.getByText(/No active listings match your search query "NonExistentQueryXYZ"/i)).toBeDefined();
  });

  it('deep-links at level 3 and level 4 with duplicate category names ("Shirts") without mixing branches and queries server by category_slug', async () => {
    const deepTree = [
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
              {
                id: 130,
                name: 'Shirts',
                slug: 'womens-shirts',
                has_children: true,
                children: [
                  { id: 140, name: 'Silk Shirts', slug: 'womens-silk-shirts', has_children: false, children: [] },
                ],
              },
            ],
          },
        ],
      },
    ];

    const deepProducts = [
      {
        id: 501,
        name: 'Men Casual Oxford Shirt',
        slug: 'men-casual-oxford-shirt',
        category: 40,
        category_name: 'Casual Shirts',
        category_slug: 'mens-casual-shirts',
        images: [],
        variants: [{ id: 1, price: '1299.00', stock_quantity: 5, currency: 'INR' }],
        average_rating: 4.6,
        review_count: 3,
      },
      {
        id: 502,
        name: 'Men Classic Dress Shirt',
        slug: 'men-classic-dress-shirt',
        category: 30,
        category_name: 'Shirts',
        category_slug: 'mens-shirts',
        images: [],
        variants: [{ id: 2, price: '1599.00', stock_quantity: 8, currency: 'INR' }],
        average_rating: 4.8,
        review_count: 6,
      },
      {
        id: 503,
        name: 'Women Georgette Shirt',
        slug: 'women-georgette-shirt',
        category: 130,
        category_name: 'Shirts',
        category_slug: 'womens-shirts',
        images: [],
        variants: [{ id: 3, price: '1499.00', stock_quantity: 4, currency: 'INR' }],
        average_rating: 4.7,
        review_count: 2,
      },
      {
        id: 504,
        name: 'Women Mulberry Silk Shirt',
        slug: 'women-mulberry-silk-shirt',
        category: 140,
        category_name: 'Silk Shirts',
        category_slug: 'womens-silk-shirts',
        images: [],
        variants: [{ id: 4, price: '2499.00', stock_quantity: 7, currency: 'INR' }],
        average_rating: 4.9,
        review_count: 9,
      },
    ];

    vi.mocked(apiModule.apiRequest).mockImplementation(async (endpoint) => {
      if (endpoint === '/api/products/categories/') return deepTree;
      if (endpoint === '/api/products/published/?category_slug=mens-shirts') {
        return deepProducts.filter((p) => p.category === 30 || p.category === 40);
      }
      if (endpoint === '/api/products/published/?category_slug=womens-silk-shirts') {
        return deepProducts.filter((p) => p.category === 140);
      }
      return [];
    });

    // Level 3 deep link: /category/mens-shirts
    const rLevel3 = renderComponent('/category/mens-shirts');
    expect(await screen.findByText('Men Casual Oxford Shirt')).toBeInTheDocument();
    expect(screen.getByText('Men Classic Dress Shirt')).toBeInTheDocument();
    expect(screen.queryByText('Women Georgette Shirt')).toBeNull();
    expect(screen.queryByText('Women Mulberry Silk Shirt')).toBeNull();

    // All 3 ancestors in breadcrumb and 4 selects rendered (level 3 has children)
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(nav).toHaveTextContent("Men's Fashion");
    expect(nav).toHaveTextContent("Men's Clothing");
    expect(nav).toHaveTextContent('Shirts');
    expect(screen.getByTestId('category-level-select-0').value).toBe('mens-fashion');
    expect(screen.getByTestId('category-level-select-1').value).toBe('mens-clothing');
    expect(screen.getByTestId('category-level-select-2').value).toBe('mens-shirts');
    expect(screen.getByTestId('category-level-select-3').value).toBe('mens-shirts');
    expect(apiModule.apiRequest).toHaveBeenCalledWith('/api/products/published/?category_slug=mens-shirts');
    rLevel3.unmount();

    // Level 4 deep link: /category/womens-silk-shirts
    renderComponent('/category/womens-silk-shirts');
    expect(await screen.findByText('Women Mulberry Silk Shirt')).toBeInTheDocument();
    expect(screen.queryByText('Men Casual Oxford Shirt')).toBeNull();
    expect(screen.queryByText('Women Georgette Shirt')).toBeNull();
    const nav4 = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(nav4).toHaveTextContent("Women's Fashion");
    expect(nav4).toHaveTextContent('Western Wear');
    expect(nav4).toHaveTextContent('Shirts');
    expect(nav4).toHaveTextContent('Silk Shirts');
    expect(screen.getByTestId('category-level-select-0').value).toBe('womens-fashion');
    expect(screen.getByTestId('category-level-select-1').value).toBe('western-wear');
    expect(screen.getByTestId('category-level-select-2').value).toBe('womens-shirts');
    expect(screen.getByTestId('category-level-select-3').value).toBe('womens-silk-shirts');
    expect(apiModule.apiRequest).toHaveBeenCalledWith('/api/products/published/?category_slug=womens-silk-shirts');
  });
});

