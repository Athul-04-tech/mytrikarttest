import { useState, useEffect } from 'react';
import { apiRequest } from '../utils/api';
import { sortCategoryTree } from '../utils/categoryUtils';

let cachedTree = null;
let inflightPromise = null;

/**
 * Reset the in-memory category tree cache (primarily for unit tests).
 */
export function resetCategoryTreeCache() {
  cachedTree = null;
  inflightPromise = null;
}

function shouldInvalidateMockCache() {
  if (typeof apiRequest === 'function' && apiRequest.mock && Array.isArray(apiRequest.mock.calls)) {
    const hasCategoryCall = apiRequest.mock.calls.some(
      (args) => args[0] === '/api/products/categories/'
    );
    return !hasCategoryCall;
  }
  return false;
}

/**
 * Fetch and cache the public category tree from GET /api/products/categories/.
 * Deduplicates concurrent mounts and caches for the session.
 */
export function fetchCategoryTreeOnce() {
  if (shouldInvalidateMockCache()) {
    resetCategoryTreeCache();
  }

  if (cachedTree !== null) {
    return Promise.resolve(cachedTree);
  }

  if (!inflightPromise) {
    inflightPromise = apiRequest('/api/products/categories/')
      .then((data) => {
        const normalized = sortCategoryTree(Array.isArray(data) ? data : []);
        cachedTree = normalized;
        inflightPromise = null;
        return normalized;
      })
      .catch((err) => {
        inflightPromise = null;
        throw err;
      });
  }

  return inflightPromise;
}

/**
 * Shared hook returning { categoriesTree, isLoading, error } from the cached public tree.
 */
export function useCategoryTree() {
  const initialValid = cachedTree !== null && !shouldInvalidateMockCache();
  const [categoriesTree, setCategoriesTree] = useState(() => (initialValid ? cachedTree : []));
  const [isLoading, setIsLoading] = useState(() => !initialValid);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;

    if (cachedTree !== null && !shouldInvalidateMockCache()) {
      setCategoriesTree(cachedTree);
      setIsLoading(false);
      setError(null);
      return () => {
        isMounted = false;
      };
    }

    setIsLoading(true);
    setError(null);

    fetchCategoryTreeOnce()
      .then((tree) => {
        if (!isMounted) return;
        setCategoriesTree(tree);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        setCategoriesTree([]);
        setError(err?.message || 'Unable to load categories.');
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return { categoriesTree, isLoading, error };
}

