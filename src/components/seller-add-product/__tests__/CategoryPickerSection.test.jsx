import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import CategoryPickerSection from '../CategoryPickerSection';

const FOUR_LEVEL_TREE = [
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
            has_children: false,
            children: [],
          },
          {
            id: 131,
            name: 'Dresses',
            slug: 'womens-dresses',
            has_children: false,
            children: [],
          },
        ],
      },
    ],
  },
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
              {
                id: 40,
                name: 'Casual Shirts',
                slug: 'mens-casual-shirts',
                has_children: false,
                children: [],
              },
            ],
          },
          {
            id: 31,
            name: 'Activewear',
            slug: 'mens-activewear',
            has_children: false,
            children: [],
          },
        ],
      },
    ],
  },
];

describe('CategoryPickerSection — Inline Browser, Always-Visible Search, and Orange Buttons', () => {
  it('1. default view shows search input and Browse all categories button, with no modal or inline browser open', () => {
    render(
      <CategoryPickerSection
        selectedCategory={null}
        onSelectCategory={vi.fn()}
        hasFilledAttributes={false}
        categoriesTree={FOUR_LEVEL_TREE}
      />
    );

    expect(
      screen.getByPlaceholderText('Search your product type (e.g. Shirts, Headphones)')
    ).toBeInTheDocument();
    const browseBtn = screen.getByRole('button', { name: /Browse all categories/i });
    expect(browseBtn).toBeInTheDocument();
    expect(browseBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('category-browse-inline')).not.toBeInTheDocument();
  });

  it('2. search returns A-Z full paths, distinguishes duplicate names, and keeps search bar visible in State 2', () => {
    function Harness() {
      const [selected, setSelected] = React.useState(null);
      return (
        <CategoryPickerSection
          selectedCategory={selected}
          onSelectCategory={setSelected}
          hasFilledAttributes={false}
          categoriesTree={FOUR_LEVEL_TREE}
        />
      );
    }

    render(<Harness />);

    const searchInput = screen.getByLabelText('Search your product type');
    fireEvent.change(searchInput, { target: { value: 'shirts' } });

    const results = screen.getByTestId('category-search-results');
    const resultLabels = within(results)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));

    // Sorted A-Z by fullPath
    expect(resultLabels).toEqual([
      "Men's Fashion › Men's Clothing › Shirts",
      "Men's Fashion › Men's Clothing › Shirts › Casual Shirts",
      "Women's Fashion › Western Wear › Shirts",
    ]);

    // Pick Women's leaf Shirts (ID 130) -> collapses search and shows State 2 with search bar still visible
    fireEvent.click(
      within(results).getByRole('button', { name: "Women's Fashion › Western Wear › Shirts" })
    );
    expect(screen.queryByTestId('category-search-results')).not.toBeInTheDocument();
    expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent(
      "Category: Women's Fashion › Western Wear › Shirts"
    );
    expect(screen.getByLabelText('Search your product type')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument();
  });

  it('3. inline browser opens inside card (no role="dialog"), toggles Change/Close, enforces leaf-only, and orders columns A-Z', () => {
    function Harness() {
      const [selected, setSelected] = React.useState(null);
      return (
        <CategoryPickerSection
          selectedCategory={selected}
          onSelectCategory={setSelected}
          hasFilledAttributes={false}
          categoriesTree={FOUR_LEVEL_TREE}
        />
      );
    }

    render(<Harness />);

    const browseBtn = screen.getByRole('button', { name: /Browse all categories/i });
    fireEvent.click(browseBtn);
    expect(browseBtn).toHaveAttribute('aria-expanded', 'true');
    expect(browseBtn).toHaveTextContent('Close');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const inlineBrowser = screen.getByTestId('category-browse-inline');
    const desktopCols = within(inlineBrowser).getByTestId('browse-desktop-columns');
    const selectBtn = within(inlineBrowser).getByRole('button', { name: 'Select this category' });
    expect(selectBtn).toBeDisabled();

    // Column 1 is A-Z: Men's Fashion before Women's Fashion
    expect(
      within(within(desktopCols).getByTestId('browse-column-1'))
        .getAllByRole('option')
        .map((o) => o.textContent.trim())
    ).toEqual(["Men's Fashion", "Women's Fashion"]);

    // Click Men's Fashion -> non-leaf keeps Select disabled
    fireEvent.click(
      within(within(desktopCols).getByTestId('browse-column-1')).getByRole('option', {
        name: "Men's Fashion",
      })
    );
    expect(selectBtn).toBeDisabled();
    expect(within(inlineBrowser).getByText('Choose a more specific category')).toBeInTheDocument();

    // Column 2: Men's Clothing -> Column 3 is A-Z: Activewear before Shirts
    fireEvent.click(
      within(within(desktopCols).getByTestId('browse-column-2')).getByRole('option', {
        name: "Men's Clothing",
      })
    );
    expect(
      within(within(desktopCols).getByTestId('browse-column-3'))
        .getAllByRole('option')
        .map((o) => o.textContent.trim())
    ).toEqual(['Activewear', 'Shirts']);

    // Click Shirts (non-leaf) -> opens Column 4 (Casual Shirts)
    fireEvent.click(
      within(within(desktopCols).getByTestId('browse-column-3')).getByRole('option', {
        name: 'Shirts',
      })
    );
    expect(selectBtn).toBeDisabled();
    expect(within(inlineBrowser).getByTestId('browse-live-path')).toHaveTextContent(
      "Men's Fashion › Men's Clothing › Shirts"
    );

    // Click Casual Shirts (leaf) -> enables Select
    fireEvent.click(
      within(within(desktopCols).getByTestId('browse-column-4')).getByRole('option', {
        name: 'Casual Shirts',
      })
    );
    expect(selectBtn).toBeEnabled();

    // Confirm -> collapses browser and updates State 2 summary
    fireEvent.click(selectBtn);
    expect(screen.queryByTestId('category-browse-inline')).not.toBeInTheDocument();
    expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent(
      "Category: Men's Fashion › Men's Clothing › Shirts › Casual Shirts"
    );

    // Orange "Change" button opens inline browser, becomes "Close", and closes again
    const changeBtn = screen.getByRole('button', { name: 'Change' });
    fireEvent.click(changeBtn);
    expect(screen.getByTestId('category-browse-inline')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('category-browse-inline')).not.toBeInTheDocument();
  });

  it('4. edit mode shows saved path with search bar, Change reopens on that path, and Escape closes', () => {
    const { rerender } = render(
      <CategoryPickerSection
        selectedCategory={{
          id: 40,
          name: 'Casual Shirts',
          category_path: [
            { id: 10, name: "Men's Fashion", slug: 'mens-fashion' },
            { id: 20, name: "Men's Clothing", slug: 'mens-clothing' },
            { id: 30, name: 'Shirts', slug: 'mens-shirts' },
            { id: 40, name: 'Casual Shirts', slug: 'mens-casual-shirts' },
          ],
        }}
        onSelectCategory={vi.fn()}
        hasFilledAttributes={false}
        categoriesTree={FOUR_LEVEL_TREE}
      />
    );

    expect(screen.getByLabelText('Search your product type')).toBeInTheDocument();
    expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent(
      "Category: Men's Fashion › Men's Clothing › Shirts › Casual Shirts"
    );

    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const inlineBrowser = screen.getByTestId('category-browse-inline');
    expect(within(inlineBrowser).getByTestId('browse-live-path')).toHaveTextContent(
      "Men's Fashion › Men's Clothing › Shirts › Casual Shirts"
    );
    const desktopCols = within(inlineBrowser).getByTestId('browse-desktop-columns');
    expect(
      within(within(desktopCols).getByTestId('browse-column-4')).getByRole('option', {
        name: 'Casual Shirts',
      })
    ).toHaveAttribute('aria-selected', 'true');

    // Escape closes inline browser
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('category-browse-inline')).not.toBeInTheDocument();

    // Non-leaf older product shows gentle note only when Change is clicked
    rerender(
      <CategoryPickerSection
        selectedCategory={{ id: 30, name: 'Shirts' }}
        onSelectCategory={vi.fn()}
        hasFilledAttributes={false}
        categoriesTree={FOUR_LEVEL_TREE}
      />
    );
    expect(screen.queryByText('Please pick a more specific category')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(screen.getByText('Please pick a more specific category')).toBeInTheDocument();
  });

  it('5. mobile drill-down works inline inside the card with back navigation', () => {
    const onSelect = vi.fn();
    render(
      <CategoryPickerSection
        selectedCategory={null}
        onSelectCategory={onSelect}
        hasFilledAttributes={false}
        categoriesTree={FOUR_LEVEL_TREE}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Browse all categories/i }));
    const inlineBrowser = screen.getByTestId('category-browse-inline');
    const mobilePane = within(inlineBrowser).getByTestId('browse-mobile-drilldown');

    // Drill down: Women's Fashion -> Western Wear
    fireEvent.click(within(mobilePane).getByRole('option', { name: "Women's Fashion" }));
    expect(within(mobilePane).getByRole('option', { name: 'Western Wear' })).toBeInTheDocument();

    // Back button returns to root list
    fireEvent.click(within(inlineBrowser).getByRole('button', { name: 'Back to parent category' }));
    expect(within(mobilePane).getByRole('option', { name: "Men's Fashion" })).toBeInTheDocument();

    // Drill down again and select leaf Shirts (ID 130)
    fireEvent.click(within(mobilePane).getByRole('option', { name: "Women's Fashion" }));
    fireEvent.click(within(mobilePane).getByRole('option', { name: 'Western Wear' }));
    fireEvent.click(within(mobilePane).getByRole('option', { name: 'Shirts' }));

    fireEvent.click(within(inlineBrowser).getByRole('button', { name: 'Select this category' }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 130, name: 'Shirts' }));
  });
});
