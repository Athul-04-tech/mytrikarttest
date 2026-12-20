import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AllCategoriesMenu from '../MegaMenu';
import CategoryNav from '../CategoryNav';
import { useCategoryTree, resetCategoryTreeCache } from '../../../hooks/useCategoryTree';
import * as apiModule from '../../../utils/api';

vi.mock('../../../utils/api', () => ({
  apiRequest: vi.fn(),
}));

const sampleTree = [
  {
    id: 10,
    name: "Men's Fashion",
    slug: 'mens-fashion',
    has_children: true,
    children: [
      {
        id: 101,
        name: "Men's Clothing",
        slug: 'mens-clothing',
        has_children: true,
        children: [
          {
            id: 1001,
            name: 'Shirts',
            slug: 'mens-shirts',
            has_children: true,
            children: [
              { id: 10001, name: 'Linen Shirts', slug: 'linen-shirts', has_children: false, children: [] },
            ],
          },
          { id: 1002, name: 'Trousers & Chinos', slug: 'mens-trousers', has_children: false, children: [] },
        ],
      },
    ],
  },
  {
    id: 20,
    name: "Women's Fashion",
    slug: 'womens-fashion',
    has_children: true,
    children: [
      {
        id: 201,
        name: 'Western Wear',
        slug: 'western-wear',
        has_children: true,
        children: [
          { id: 2001, name: 'Shirts', slug: 'womens-shirts', has_children: false, children: [] },
        ],
      },
    ],
  },
  {
    id: 30,
    name: 'Gift Cards',
    slug: 'gift-cards',
    has_children: false,
    children: [],
  },
];

function TreeConsumerProbe({ label }) {
  const { categoriesTree, isLoading, error } = useCategoryTree();
  return (
    <div data-testid={`probe-${label}`}>
      {isLoading ? 'loading' : error ? `error:${error}` : `count:${categoriesTree.length}`}
    </div>
  );
}

describe('Category MegaMenu & Shared Tree Hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCategoryTreeCache();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('1. shared hook fetches GET /api/products/categories/ once and shares it across components', async () => {
    vi.mocked(apiModule.apiRequest).mockResolvedValue(sampleTree);

    render(
      <MemoryRouter>
        <AllCategoriesMenu />
        <CategoryNav />
        <TreeConsumerProbe label="a" />
        <TreeConsumerProbe label="b" />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('probe-a')).toHaveTextContent('count:3');
      expect(screen.getByTestId('probe-b')).toHaveTextContent('count:3');
    });

    const categoryCalls = vi
      .mocked(apiModule.apiRequest)
      .mock.calls.filter(([endpoint]) => endpoint === '/api/products/categories/');
    expect(categoryCalls).toHaveLength(1);
  });

  it('2. hover opens right panel with hover intent, mouse-leave closes it, and Escape closes it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(apiModule.apiRequest).mockResolvedValue(sampleTree);

    render(
      <MemoryRouter>
        <AllCategoriesMenu />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /All Categories/i })).not.toBeDisabled();
    });

    const trigger = screen.getByRole('button', { name: /All Categories/i });
    fireEvent.click(trigger);

    const desktopMenu = screen.getByTestId('desktop-mega-menu');
    expect(desktopMenu).toBeInTheDocument();

    // Hover Women's Fashion after 120ms hover-intent
    const womensItem = within(desktopMenu).getByRole('menuitem', { name: "Women's Fashion" });
    fireEvent.mouseEnter(womensItem);
    act(() => {
      vi.advanceTimersByTime(130);
    });

    expect(within(desktopMenu).getByRole('link', { name: /View all Women's Fashion/i })).toBeInTheDocument();
    expect(within(desktopMenu).getByRole('link', { name: 'Western Wear' })).toBeInTheDocument();

    // Escape closes and restores focus
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('desktop-mega-menu')).not.toBeInTheDocument();

    // Reopen and close via mouse leave
    fireEvent.click(trigger);
    expect(screen.getByTestId('desktop-mega-menu')).toBeInTheDocument();
    fireEvent.mouseLeave(trigger.parentElement);
    act(() => {
      vi.advanceTimersByTime(130);
    });
    expect(screen.queryByTestId('desktop-mega-menu')).not.toBeInTheDocument();
  });

  it('3. top strip hover opens MegaMenuPanel under hovered item and hides level-4 children', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(apiModule.apiRequest).mockResolvedValue(sampleTree);

    render(
      <MemoryRouter>
        <CategoryNav />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: "Browse Men's Fashion Category" })).toBeInTheDocument();
    });

    const mensStripBtn = screen.getByRole('button', { name: "Browse Men's Fashion Category" });
    fireEvent.mouseEnter(mensStripBtn);
    act(() => {
      vi.advanceTimersByTime(130);
    });

    const stripPanel = screen.getByTestId('strip-mega-menu-panel');
    expect(stripPanel).toBeInTheDocument();
    expect(within(stripPanel).getByRole('link', { name: /View all Men's Fashion/i })).toHaveAttribute(
      'href',
      '/category/10'
    );
    expect(within(stripPanel).getByRole('link', { name: "Men's Clothing" })).toHaveAttribute(
      'href',
      '/category/101'
    );
    expect(within(stripPanel).getByRole('link', { name: 'Shirts' })).toHaveAttribute('href', '/category/1001');
    // Level 4 ("Linen Shirts") must NOT appear inside the MegaMenu panel
    expect(within(stripPanel).queryByText('Linen Shirts')).not.toBeInTheDocument();

    // Escape closes strip hover panel
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('strip-mega-menu-panel')).not.toBeInTheDocument();
  });

  it('4. renders same-named categories ("Shirts") under their respective parents with distinct ID links and hides panel for leaf-only top categories', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(apiModule.apiRequest).mockResolvedValue(sampleTree);

    render(
      <MemoryRouter>
        <AllCategoriesMenu />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /All Categories/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /All Categories/i }));
    const desktopMenu = screen.getByTestId('desktop-mega-menu');

    // Men's Fashion > Men's Clothing > Shirts (/category/1001)
    fireEvent.focus(within(desktopMenu).getByRole('menuitem', { name: "Men's Fashion" }));
    const mensShirtsLink = within(desktopMenu).getByRole('link', { name: 'Shirts' });
    expect(mensShirtsLink).toHaveAttribute('href', '/category/1001');

    // Women's Fashion > Western Wear > Shirts (/category/2001)
    fireEvent.focus(within(desktopMenu).getByRole('menuitem', { name: "Women's Fashion" }));
    const womensShirtsLink = within(desktopMenu).getByRole('link', { name: 'Shirts' });
    expect(womensShirtsLink).toHaveAttribute('href', '/category/2001');

    // Leaf-only top category ("Gift Cards") opens no right panel
    fireEvent.focus(within(desktopMenu).getByRole('menuitem', { name: 'Gift Cards' }));
    expect(within(desktopMenu).queryByRole('region')).not.toBeInTheDocument();
  });

  it('5. mobile drill-down: tap parent to see children, View all link exists, and back button returns', async () => {
    vi.mocked(apiModule.apiRequest).mockResolvedValue(sampleTree);

    render(
      <MemoryRouter>
        <AllCategoriesMenu />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /All Categories/i })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /All Categories/i }));
    const drawer = screen.getByTestId('mobile-category-drawer');

    // Tap Men's Fashion to drill down
    fireEvent.click(within(drawer).getByRole('button', { name: "Men's Fashion" }));
    expect(within(drawer).getByRole('link', { name: /View all in Men's Fashion/i })).toHaveAttribute(
      'href',
      '/category/10'
    );
    expect(within(drawer).getByRole('button', { name: "Men's Clothing" })).toBeInTheDocument();

    // Drill down to Men's Clothing -> sees Trousers & Chinos link and Shirts drill-down button
    fireEvent.click(within(drawer).getByRole('button', { name: "Men's Clothing" }));
    expect(within(drawer).getByRole('link', { name: /View all in Men's Clothing/i })).toHaveAttribute(
      'href',
      '/category/101'
    );
    expect(within(drawer).getByRole('link', { name: 'Trousers & Chinos' })).toHaveAttribute(
      'href',
      '/category/1002'
    );

    // Drill down to Shirts -> sees View all in Shirts and level-4 Linen Shirts
    fireEvent.click(within(drawer).getByRole('button', { name: 'Shirts' }));
    expect(within(drawer).getByRole('link', { name: /View all in Shirts/i })).toHaveAttribute(
      'href',
      '/category/1001'
    );
    expect(within(drawer).getByRole('link', { name: 'Linen Shirts' })).toHaveAttribute(
      'href',
      '/category/10001'
    );

    // Back returns to Men's Clothing
    fireEvent.click(within(drawer).getByRole('button', { name: /Back to parent category/i }));
    expect(within(drawer).getByRole('link', { name: /View all in Men's Clothing/i })).toBeInTheDocument();
  });

  it('6. loading and error states do not crash and disable button with tooltip on failure', async () => {
    let rejectFn;
    vi.mocked(apiModule.apiRequest).mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectFn = reject;
        })
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<AllCategoriesMenu />} />
        </Routes>
      </MemoryRouter>
    );

    // Loading state: button is present and does not crash
    const trigger = screen.getByRole('button', { name: /All Categories/i });
    expect(trigger).toBeInTheDocument();

    // Reject API call -> error state disables trigger gracefully with tooltip
    act(() => {
      rejectFn(new Error('Network down'));
    });

    await waitFor(() => {
      expect(trigger).toBeDisabled();
      expect(trigger).toHaveAttribute('title', 'Categories temporarily unavailable');
    });
  });
});

