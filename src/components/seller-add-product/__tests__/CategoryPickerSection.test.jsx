import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import CategoryPickerSection from '../CategoryPickerSection';

const FOUR_LEVEL_TREE = [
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
            has_children: false,
            children: [],
          },
        ],
      },
    ],
  },
];

describe('CategoryPickerSection — Any-Depth Drill-Down, Full-Path Search, and Edit Highlight', () => {
  it('supports 3 and 4 level drill-down, marks has_children, allows non-leaf selection, and shows full selected path', () => {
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

    // Level 1 visible initially, marked with Has sub-categories
    const level1 = screen.getByTestId('category-level-1');
    expect(level1).toHaveTextContent("Men's Fashion");
    expect(level1).toHaveTextContent('Has sub-categories');

    // Click Level 1 -> selects Men's Fashion (non-leaf allowed) and opens Level 2
    fireEvent.click(screen.getByRole('button', { name: /^Men's Fashion/i }));
    expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent("Men's Fashion (ID: 10)");
    expect(screen.getByTestId('category-level-2')).toHaveTextContent("Men's Clothing");

    // Click Level 2 -> opens Level 3
    fireEvent.click(screen.getByRole('button', { name: /Men's Clothing/i }));
    expect(screen.getByTestId('category-level-3')).toHaveTextContent('Shirts');

    // Click Level 3 -> selects Shirts and opens Level 4
    fireEvent.click(screen.getByRole('button', { name: /Shirts/i }));
    expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent("Men's Fashion › Men's Clothing › Shirts (ID: 30)");
    expect(screen.getByTestId('category-level-4')).toHaveTextContent('Casual Shirts');

    // Click Level 4 -> selects leaf and shows 4-level path
    fireEvent.click(screen.getByRole('button', { name: /Casual Shirts/i }));
    expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent(
      "Men's Fashion › Men's Clothing › Shirts › Casual Shirts (ID: 40)"
    );
  });

  it('searches across full paths and distinguishes duplicate leaf names across branches', () => {
    const onSelect = vi.fn();
    render(
      <CategoryPickerSection
        selectedCategory={null}
        onSelectCategory={onSelect}
        hasFilledAttributes={false}
        categoriesTree={FOUR_LEVEL_TREE}
      />
    );

    const searchInput = screen.getByLabelText('Search categories');
    fireEvent.change(searchInput, { target: { value: 'shirts' } });

    const results = screen.getByTestId('category-search-results');
    expect(results).toHaveTextContent("Men's Fashion › Men's Clothing › Shirts");
    expect(results).toHaveTextContent("Men's Fashion › Men's Clothing › Shirts › Casual Shirts");
    expect(results).toHaveTextContent("Women's Fashion › Western Wear › Shirts");

    fireEvent.click(screen.getByRole('button', { name: "Women's Fashion › Western Wear › Shirts" }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 130, name: 'Shirts' }));
  });

  it('highlights the product category by ID in edit mode across 4 levels and displays full path', () => {
    render(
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

    const level4Btn = screen.getByRole('button', { name: /Casual Shirts/i });
    expect(level4Btn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('selected-category-path-banner')).toHaveTextContent(
      "Men's Fashion › Men's Clothing › Shirts › Casual Shirts (ID: 40)"
    );
  });
});
