import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, Link, useParams, useSearchParams } from 'react-router-dom';
import { 
  ArrowLeft, 
  Layers, 
  Sparkles, 
  Save, 
  ChevronRight, 
  ShieldCheck, 
  CheckCircle2, 
  Info,
  AlertTriangle,
  Loader2 
} from 'lucide-react';
import { generateCartesianVariants } from '../utils/variantGenerator';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../utils/api';

// Modular Sections
import CategoryPickerSection, { AdditionalCategoriesSection } from '../components/seller-add-product/CategoryPickerSection';
import DynamicAttributesSection from '../components/seller-add-product/DynamicAttributesSection';
import VariantGeneratorSection from '../components/seller-add-product/VariantGeneratorSection';
import SinglePriceStockSection from '../components/seller-add-product/SinglePriceStockSection';
import ProductBasicInfoSection from '../components/seller-add-product/ProductBasicInfoSection';
import ProductMediaSection from '../components/seller-add-product/ProductMediaSection';
import ShippingComplianceSection from '../components/seller-add-product/ShippingComplianceSection';
import SeoMetadataSection from '../components/seller-add-product/SeoMetadataSection';
import PendingRequestsSidebarWidget from '../components/seller-add-product/PendingRequestsSidebarWidget';
import RequestValueModal from '../components/seller-add-product/RequestValueModal';
import RequestBrandModal from '../components/seller-add-product/RequestBrandModal';
import StickyActionBar from '../components/seller-add-product/StickyActionBar';
import { useSellerProducts } from '../context/SellerProductsContext';

export default function SellerAddProductPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { id: paramId } = useParams();
  const [searchParams] = useSearchParams();

  const editProductId = paramId || searchParams.get('edit');
  const isEditMode = Boolean(editProductId);

  // Real Backend State
  const [categoriesTree, setCategoriesTree] = useState([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(false);
  const [categoryAttributes, setCategoryAttributes] = useState([]);
  const [isLoadingAttributes, setIsLoadingAttributes] = useState(false);
  const [isLoadingEditData, setIsLoadingEditData] = useState(isEditMode);
  const [editLoaded, setEditLoaded] = useState(false);

  // 1. Category State
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [additionalCategories, setAdditionalCategories] = useState([]);
  const [additionalCategoriesTouched, setAdditionalCategoriesTouched] = useState(false);
  const [additionalCategoriesError, setAdditionalCategoriesError] = useState(null);
  const [additionalRemovedNotice, setAdditionalRemovedNotice] = useState(null);
  const [reviewInfoNotice, setReviewInfoNotice] = useState(null);
  const categoryPickerRef = useRef(null);

  // 2. Dynamic Attribute Selections State
  const [attributeValues, setAttributeValues] = useState({});

  // 3. Basic Identity State (Initialized empty when editing or adding)
  const [title, setTitle] = useState('');
  const [brand, setBrand] = useState(isEditMode ? '' : '');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [baseSku, setBaseSku] = useState('');
  const [slug, setSlug] = useState('');

  // 3b. Official Brand Authorization State
  const [officialBrands, setOfficialBrands] = useState([]);
  const [selectedOfficialBrandId, setSelectedOfficialBrandId] = useState('');
  const [brandAuthDocument, setBrandAuthDocument] = useState(null);
  const [brandAuthError, setBrandAuthError] = useState(null);
  const [isUploadingBrandAuth, setIsUploadingBrandAuth] = useState(false);
  const [isRequestBrandOpen, setIsRequestBrandOpen] = useState(false);
  const { requestBrand } = useSellerProducts();

  // Fetch official catalog brands from GET /api/products/brands/
  useEffect(() => {
    async function loadOfficialBrands() {
      try {
        const brands = await apiRequest('/api/products/brands/');
        setOfficialBrands(Array.isArray(brands) ? brands : []);
      } catch (err) {
        console.warn('Failed to fetch official catalog brands:', err);
        setOfficialBrands([]);
      }
    }
    loadOfficialBrands();
  }, []);

  // 4. Pricing & Inventory State
  const [mrp, setMrp] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [stockQuantity, setStockQuantity] = useState('');

  // 5. Variants Matrix State
  const [variants, setVariants] = useState([]);
  const [baseVariant, setBaseVariant] = useState(null);

  // 6. Media Gallery State
  const [images, setImages] = useState([]);

  // 7. Shipping & Compliance State
  const [weightKg, setWeightKg] = useState('');
  const [dimensions, setDimensions] = useState('');
  const [countryOfOrigin, setCountryOfOrigin] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [inheritShippingPolicy, setInheritShippingPolicy] = useState(true);
  const [inheritReturnPolicy, setInheritReturnPolicy] = useState(true);

  // 8. SEO Metadata State
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');

  // 9. Governance, Draft & Submission State
  const [requestModalAttr, setRequestModalAttr] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [savedProductId, setSavedProductId] = useState(editProductId ? Number(editProductId) : null);
  const [backendSubmissionError, setBackendSubmissionError] = useState(null);
  const [editVariantsReady, setEditVariantsReady] = useState(!isEditMode);

  // Sync savedProductId immediately if editProductId exists
  useEffect(() => {
    if (editProductId) {
      setSavedProductId(Number(editProductId));
    }
  }, [editProductId]);

  // SEO Standard
  useEffect(() => {
    document.title = isEditMode 
      ? `Edit Product Listing #${editProductId} — MytriKart Seller Hub` 
      : "Add Product Listing — MytriKart Seller Hub";
  }, [isEditMode, editProductId]);

  // Fetch Full Detail when in Edit Mode
  useEffect(() => {
    if (!editProductId) return;

    let isMounted = true;
    setEditVariantsReady(false);
    setBaseVariant(null);
    async function loadProductDetail() {
      setIsLoadingEditData(true);
      try {
        const product = await apiRequest(`/api/products/vendor/products/${editProductId}/detail/`);
        if (!isMounted) return;

        setTitle(product.name || '');
        setSlug(product.slug || '');
        setDescription(product.description || '');
        setHsnCode(product.hsn_code || '');
        setMetaTitle(product.meta_title || '');
        setMetaDescription(product.meta_description || '');
        setInheritShippingPolicy(!product.shipping_override_enabled);
        setInheritReturnPolicy(!product.refund_warranty_override_enabled);

        if (product.category) {
          setSelectedCategory({
            id: product.category,
            name: product.category_name || `Category #${product.category}`,
            category_path: Array.isArray(product.category_path) ? product.category_path : null,
          });
        }

        if (Array.isArray(product.additional_categories)) {
          setAdditionalCategories(
            product.additional_categories.map((cat) => ({
              id: cat.id,
              name: cat.name,
              slug: cat.slug,
              path: Array.isArray(cat.path) ? cat.path : [],
              fullPath:
                Array.isArray(cat.path) && cat.path.length > 0
                  ? cat.path.map((n) => n.name).filter(Boolean).join(' › ')
                  : cat.name,
            }))
          );
        } else {
          setAdditionalCategories([]);
        }

        const attrMap = {};
        let foundBrand = '';
        if (Array.isArray(product.attribute_values)) {
          product.attribute_values.forEach(av => {
            const attrId = av.category_attribute || av.category_attribute_id;
            const val =
              av.value_name ??
              av.selected_value ??
              (av.raw_value !== undefined && av.raw_value !== null && av.raw_value !== ''
                ? av.raw_value
                : av.value);
            if (attrId && val !== undefined && val !== null) {
              attrMap[attrId] = val;
            }
            const nameLower = (av.attribute_name || av.category_attribute_name || '').toLowerCase();
            if (nameLower === 'brand') {
              foundBrand = av.value_name || av.raw_value || av.selected_value || '';
            }
          });
        }
        setAttributeValues(attrMap);

        if (product.official_brand !== null && product.official_brand !== undefined && product.official_brand !== '') {
          setSelectedOfficialBrandId(String(product.official_brand));
          const resolvedOfficialName =
            product.official_brand_name ||
            officialBrands.find(b => String(b.id) === String(product.official_brand))?.name ||
            foundBrand ||
            '';
          if (resolvedOfficialName) {
            setBrand(resolvedOfficialName);
          }
        } else {
          setSelectedOfficialBrandId('');
          if (foundBrand) setBrand(foundBrand);
        }

        const existingAuthUrl = product.brand_authorization_access_url || product.brand_authorization?.document || '';
        if (product.brand_authorization || existingAuthUrl) {
          const rawName =
            product.brand_authorization?.file_name ||
            product.brand_authorization?.name ||
            (existingAuthUrl ? existingAuthUrl.split('?')[0].split('/').filter(Boolean).pop() : '') ||
            'brand_authorization_doc';
          setBrandAuthDocument({
            ...(typeof product.brand_authorization === 'object' && product.brand_authorization !== null
              ? product.brand_authorization
              : {}),
            file_name: rawName,
            name: rawName,
            url: existingAuthUrl || null,
            isExisting: true,
            isPendingUpload: false,
          });
        }

        if (Array.isArray(product.variants) && product.variants.length > 0) {
          const firstVariant = product.variants[0];
          setSellingPrice(firstVariant.price ? String(firstVariant.price) : '');
          setMrp(firstVariant.mrp !== null && firstVariant.mrp !== undefined ? String(firstVariant.mrp) : '');
          setStockQuantity(firstVariant.stock_quantity !== undefined ? String(firstVariant.stock_quantity) : '');
          setBaseSku(firstVariant.sku_code || '');

          const isSingleBaseVariant =
            product.variants.length === 1 &&
            (!firstVariant.attributes || Object.keys(firstVariant.attributes).length === 0);

          if (isSingleBaseVariant) {
            setBaseVariant({
              id: firstVariant.id,
              sku: firstVariant.sku_code || '',
              price: firstVariant.price,
              mrp: firstVariant.mrp !== null && firstVariant.mrp !== undefined ? firstVariant.mrp : '',
              stock: firstVariant.stock_quantity,
              isActive: firstVariant.is_active,
            });
            setVariants([]);
          } else {
            const formattedVariants = product.variants.map((v) => ({
              id: v.id,
              comboId: Object.values(v.attributes || {}).join('__') || `VAR-${v.id}`,
              sku: v.sku_code,
              combinationLabel: Object.entries(v.attributes || {}).map(([k, val]) => `${k}: ${val}`).join(' / ') || 'Base Variant',
              combinationMap: v.attributes || {},
              mrp: v.mrp !== null && v.mrp !== undefined ? v.mrp : '',
              price: v.price,
              stock: v.stock_quantity,
              isActive: v.is_active,
            }));
            setVariants(formattedVariants);
          }
        }

        setEditLoaded(true);
        toast.info("Product Loaded for Editing", `Loaded details for product listing #${editProductId}.`);
      } catch (err) {
        console.error('Failed to fetch existing product detail for edit:', err);
        toast.error("Error Loading Product", "Unable to fetch existing product details.");
      } finally {
        if (isMounted) setIsLoadingEditData(false);
      }
    }

    loadProductDetail();
    return () => { isMounted = false; };
  }, [editProductId]);

  // Fetch Real Category Tree on Mount
  useEffect(() => {
    async function loadCategories() {
      setIsLoadingCategories(true);
      try {
        const tree = await apiRequest('/api/products/categories/');
        if (Array.isArray(tree) && tree.length > 0) {
          setCategoriesTree(tree);
        } else {
          setCategoriesTree([]);
        }
      } catch (err) {
        console.warn('Backend category fetch failed:', err);
        setCategoriesTree([]);
      } finally {
        setIsLoadingCategories(false);
      }
    }
    loadCategories();
  }, [isEditMode]);

  // Fetch Category Attributes when Selected Category changes
  useEffect(() => {
    if (!selectedCategory || !selectedCategory.id) return;

    // Check if category has a numeric ID (real backend category)
    if (typeof selectedCategory.id === 'number') {
      async function loadAttributes() {
        setIsLoadingAttributes(true);
        try {
          const attrs = await apiRequest(`/api/products/categories/${selectedCategory.id}/attributes/`);
          setCategoryAttributes(Array.isArray(attrs) ? attrs : []);
        } catch (err) {
          console.warn(`Failed to fetch attributes for category ${selectedCategory.id}:`, err);
          setCategoryAttributes([]);
        } finally {
          setIsLoadingAttributes(false);
        }
      }
      loadAttributes();
    } else {
      // Mock category fallback
      setCategoryAttributes(selectedCategory.attributes || []);
    }
  }, [selectedCategory]);

  // Resolve official brand name from brands list in edit mode if official_brand_name was not provided
  useEffect(() => {
    if (!isEditMode || !selectedOfficialBrandId || officialBrands.length === 0) return;
    if (brand && brand.trim()) return;
    const found = officialBrands.find(b => String(b.id) === String(selectedOfficialBrandId));
    if (found?.name) {
      setBrand(found.name);
    }
  }, [isEditMode, selectedOfficialBrandId, officialBrands, brand]);

  // Seed variation attribute selections from loaded variants once categoryAttributes load in edit mode
  useEffect(() => {
    if (!isEditMode || !editLoaded || editVariantsReady) return;
    if (!Array.isArray(categoryAttributes) || categoryAttributes.length === 0) return;

    const variationAttrs = categoryAttributes.filter(
      a => a.is_variation_capable ?? a.variationCapable
    );
    if (variationAttrs.length === 0 || !Array.isArray(variants) || variants.length === 0) {
      setEditVariantsReady(true);
      return;
    }

    const seededAttrs = {};
    variationAttrs.forEach(attr => {
      const attrName = (attr.attribute_name || attr.name || '').toLowerCase();
      const selectedSet = new Set();
      variants.forEach(v => {
        const snap = v.combinationMap || {};
        const matchedKey = Object.keys(snap).find(k => k.toLowerCase() === attrName);
        if (matchedKey && snap[matchedKey] !== undefined && snap[matchedKey] !== null && snap[matchedKey] !== '') {
          selectedSet.add(String(snap[matchedKey]));
        }
      });
      if (selectedSet.size > 0) {
        seededAttrs[attr.id] = Array.from(selectedSet);
      }
    });

    if (Object.keys(seededAttrs).length > 0) {
      setVariants(prev =>
        prev.map(v => {
          const snap = v.combinationMap || {};
          const orderedValues = variationAttrs
            .filter(attr => seededAttrs[attr.id]?.length > 0)
            .map(attr => {
              const attrName = (attr.attribute_name || attr.name || '').toLowerCase();
              const matchedKey = Object.keys(snap).find(k => k.toLowerCase() === attrName);
              return matchedKey ? String(snap[matchedKey]) : '';
            })
            .filter(Boolean);
          return orderedValues.length > 0
            ? { ...v, comboId: orderedValues.join('__') }
            : v;
        })
      );
      setAttributeValues(prev => ({ ...prev, ...seededAttrs }));
    }
    setEditVariantsReady(true);
  }, [isEditMode, editLoaded, editVariantsReady, categoryAttributes, variants]);

  // Compute Real Cartesian Variants whenever multi-selected variation attributes or pricing changes
  useEffect(() => {
    if (isEditMode && !editVariantsReady) {
      return;
    }

    const baseData = {
      title,
      brand,
      mrp,
      sellingPrice,
      stockQuantity,
      baseSku,
      coverImage: images[0] || null
    };

    const attrsToUse = categoryAttributes.length > 0 ? categoryAttributes : (selectedCategory?.attributes || []);

    const computed = generateCartesianVariants(
      attributeValues,
      attrsToUse,
      baseData,
      variants
    );

    setVariants(computed);
  }, [attributeValues, selectedCategory, categoryAttributes, title, brand, mrp, sellingPrice, stockQuantity, baseSku, images, isEditMode, editVariantsReady]);

  // Handle Category Switching
  const handleSelectCategory = (newCat) => {
    setSelectedCategory(newCat);
    setAttributeValues({});
    setVariants([]);
    setBaseVariant(null);
    setBackendSubmissionError(null);
    setAdditionalCategoriesError(null);
    if (newCat?.id != null) {
      setAdditionalCategories((prev) => {
        const filtered = prev.filter((item) => String(item.id) !== String(newCat.id));
        if (filtered.length !== prev.length) {
          setAdditionalCategoriesTouched(true);
          setAdditionalRemovedNotice('Removed because it is now your main category.');
        } else {
          setAdditionalRemovedNotice(null);
        }
        return filtered;
      });
    }
    if (newCat.defaultHsn) setHsnCode(newCat.defaultHsn);
    if (newCat.defaultGst) setGstRate(newCat.defaultGst);
    if (newCat.suggestedWeightKg) setWeightKg(newCat.suggestedWeightKg);
    if (newCat.suggestedDimensions) setDimensions(newCat.suggestedDimensions);
    toast.info("Category Schema Loaded", `Loaded specifications schema for ${newCat.name || newCat.displayName}.`);
  };

  const brandAttribute = useMemo(() => {
    return categoryAttributes.find(attr =>
      attr.attribute_name?.toLowerCase() === 'brand' || attr.name?.toLowerCase() === 'brand'
    );
  }, [categoryAttributes]);

  useEffect(() => {
    if (brandAttribute?.id) {
      setAttributeValues(prev => ({ ...prev, [brandAttribute.id]: brand }));
    }
  }, [brand, brandAttribute?.id]);

  // Handle Dynamic Attribute Change
  const handleChangeAttribute = (attrId, value) => {
    if (String(attrId) === String(brandAttribute?.id)) setBrand(value);
    setAttributeValues(prev => ({
      ...prev,
      [attrId]: value
    }));
    setBackendSubmissionError(null);
  };

  // Official Brand Selection Handler
  const handleOfficialBrandChange = (newBrandId) => {
    setSelectedOfficialBrandId(newBrandId);
    setBrandAuthError(null);
    if (!newBrandId) {
      setBrandAuthDocument(null);
    } else {
      const found = officialBrands.find(b => String(b.id) === String(newBrandId));
      if (found) {
        setBrand(found.name);
      } else {
        setBrand(`Official Brand #${newBrandId}`);
      }
    }
  };

  // Upload Brand Authorization Document Handler
  const handleUploadBrandAuthDocument = (file) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setBrandAuthError("File size exceeds 10 MiB limit.");
      toast.error("File Too Large", "Brand authorization document must be less than 10 MiB.");
      return;
    }
    setBrandAuthError(null);
    setBrandAuthDocument({
      file,
      file_name: file.name,
      name: file.name,
      isPendingUpload: true
    });
    toast.success("Document Selected", `Selected "${file.name}" as Official Brand Authorization proof.`);
  };

  // Submit New Brand Request via Governance Flow
  const handleRequestBrandSubmit = async ({ brandName, reason }) => {
    try {
      const res = await apiRequest('/api/products/vendor/brand-requests/', {
        method: 'POST',
        body: JSON.stringify({
          requested_name: brandName,
          reason: reason || 'Vendor catalog requirement for official distribution.'
        })
      });
      if (requestBrand) requestBrand(res);
      toast.success("Brand Request Submitted", `Submitted request for "${brandName}". Admin status: Pending.`);
      setIsRequestBrandOpen(false);
    } catch (err) {
      const msg = err.message || 'Failed to submit brand request';
      toast.error("Request Submission Failed", msg);
    }
  };

  // Bulk Variant Updates
  const handleUpdateVariant = (variantId, updatedProps) => {
    setVariants(prev => prev.map(v => v.id === variantId ? { ...v, ...updatedProps } : v));
  };

  const handleBulkApplyPrice = (newPrice) => {
    setVariants(prev => prev.map(v => ({ ...v, price: newPrice })));
  };

  const handleBulkApplyStock = (newStock) => {
    setVariants(prev => prev.map(v => ({ ...v, stock: newStock })));
  };

  // Validation Checks
  const validationErrors = useMemo(() => {
    const errors = [];
    if (!selectedCategory || !selectedCategory.id) errors.push("Choose a category");
    if (!title.trim()) errors.push("Product Listing Title is required");
    if (!brand.trim()) errors.push("Brand Name is required");
    if ((brand.trim() || selectedOfficialBrandId) && !brandAuthDocument) {
      errors.push("Brand Authorization Document is required for any brand.");
    }
    if (!description.trim()) errors.push("Product Description is required");

    if (variants.length === 0) {
      if (sellingPrice === '' || sellingPrice === null || sellingPrice === undefined || Number(sellingPrice) <= 0) {
        errors.push("Selling Price must be greater than 0");
      }
      if (stockQuantity === '' || stockQuantity === null || stockQuantity === undefined || Number(stockQuantity) < 0) {
        errors.push("Available Stock Quantity is required");
      }
      if (mrp !== '' && mrp !== null && mrp !== undefined) {
        if (Number(mrp) < 0 || (sellingPrice !== '' && Number(mrp) < Number(sellingPrice))) {
          errors.push("MRP must be non-negative and at least the selling price.");
        }
      }
    }

    // Check required attributes
    const attrsList = categoryAttributes.length > 0 ? categoryAttributes : (selectedCategory?.attributes || []);
    attrsList.forEach(attr => {
      const isReq = attr.is_required !== undefined ? attr.is_required : attr.required;
      if (isReq) {
        const val = attributeValues[attr.id];
        const isEmpty = val === undefined || val === null || val === '' || (Array.isArray(val) && val.length === 0);
        if (isEmpty) {
          const attrName = attr.attribute_name || attr.name;
          errors.push(`Required specification: ${attrName}`);
        }
      }
    });

    return errors;
  }, [title, brand, selectedOfficialBrandId, brandAuthDocument, description, selectedCategory, categoryAttributes, attributeValues, variants.length, sellingPrice, stockQuantity, mrp]);

  const hasFilledAttributes = Object.keys(attributeValues).length > 0;

  // Helper to persist non-variation product attribute values via POST /api/products/vendor/products/<pk>/attributes/
  const persistProductAttributes = async (targetProductId) => {
    const attrsList = categoryAttributes.length > 0 ? categoryAttributes : (selectedCategory?.attributes || []);
    if (!attrsList || attrsList.length === 0) return;

    const attributePayload = attrsList
      .filter(attr => !(attr.is_variation_capable ?? attr.variationCapable))
      .flatMap(attr => {
      const isBrand = attr.attribute_name?.toLowerCase() === 'brand' || attr.name?.toLowerCase() === 'brand';
      const value = isBrand ? brand.trim() : attributeValues[attr.id];
      if (value === undefined || value === null || value === '') return [];

      if (attr.field_type === 'dropdown') {
        const allowed = attr.allowed_values || attr.values || [];
        const option = allowed.find(opt =>
          String(opt.id) === String(value) ||
          String(opt.value || opt.name || opt).toLowerCase() === String(value).toLowerCase()
        );
        if (!option) {
          throw new Error(`Select a valid value for ${attr.attribute_name || attr.name}.`);
        }
        return [{ category_attribute_id: attr.id, value_id: option.id }];
      }
      return [{ category_attribute_id: attr.id, raw_value: String(value) }];
    });

    if (attributePayload.length > 0) {
      await apiRequest(`/api/products/vendor/products/${targetProductId}/attributes/`, {
        method: 'POST',
        body: JSON.stringify(attributePayload)
      });
    }
  };

  const uploadPendingBrandAuthorization = async (targetProductId) => {
    if (!brandAuthDocument?.isPendingUpload || !brandAuthDocument?.file) return;
    const formData = new FormData();
    formData.append('document', brandAuthDocument.file);
    const authRes = await apiRequest(`/api/products/vendor/products/${targetProductId}/brand-authorization/`, {
      method: 'POST', body: formData
    });
    setBrandAuthDocument(authRes);
  };

  // Helper to persist variant updates (PATCH existing variants, POST new variants or base variant)
  const persistProductVariants = async (targetProductId) => {
    if (!variants || variants.length === 0) {
      const hasPrice = sellingPrice !== '' && sellingPrice !== null && sellingPrice !== undefined;
      const hasStock = stockQuantity !== '' && stockQuantity !== null && stockQuantity !== undefined;
      if (!hasPrice || !hasStock) return;

      const hasMrp = mrp !== '' && mrp !== null && mrp !== undefined;
      if (baseVariant?.id) {
        await apiRequest(`/api/products/vendor/products/${targetProductId}/variants/${baseVariant.id}/`, {
          method: 'PATCH',
          body: JSON.stringify({
            price: Number(sellingPrice),
            mrp: hasMrp ? Number(mrp) : null,
            stock_quantity: Number(stockQuantity),
            sku_code: baseSku.trim() || baseVariant.sku,
            is_active: baseVariant.isActive !== false,
          }),
        });
        setBaseVariant(prev =>
          prev
            ? {
                ...prev,
                sku: baseSku.trim() || prev.sku,
                price: Number(sellingPrice),
                mrp: hasMrp ? Number(mrp) : '',
                stock: Number(stockQuantity),
              }
            : prev
        );
        return;
      }

      const basePayload = {
        attribute_value_map: {},
        base_price: Number(sellingPrice),
        base_stock: Number(stockQuantity),
      };
      if (baseSku.trim()) {
        basePayload.base_sku = baseSku.trim();
      }
      if (hasMrp) {
        basePayload.base_mrp = Number(mrp);
      }

      const res = await apiRequest(`/api/products/vendor/products/${targetProductId}/variants/`, {
        method: 'POST',
        body: JSON.stringify(basePayload),
      });
      const createdBase = Array.isArray(res?.variants) ? res.variants[0] : null;
      if (createdBase?.id) {
        setBaseVariant({
          id: createdBase.id,
          sku: createdBase.sku_code || baseSku.trim(),
          price: createdBase.price ?? Number(sellingPrice),
          mrp: createdBase.mrp !== null && createdBase.mrp !== undefined ? createdBase.mrp : (hasMrp ? Number(mrp) : ''),
          stock: createdBase.stock_quantity ?? Number(stockQuantity),
          isActive: createdBase.is_active !== false,
        });
      }
      return;
    }
    // Drafts can be saved before variant SKU, price, and stock are entered.
    if (variants.some(variant => !String(variant.sku || '').trim() || variant.price === '' || variant.price == null || variant.stock === '' || variant.stock == null)) return;

    const existingVariants = variants.filter(v => typeof v.id === 'number' || (!isNaN(v.id) && !String(v.id).startsWith('VAR-')));

    // 1. PATCH existing variants individually via PATCH /api/products/vendor/products/<pk>/variants/<variant_pk>/
    for (const v of existingVariants) {
      await apiRequest(`/api/products/vendor/products/${targetProductId}/variants/${v.id}/`, {
        method: 'PATCH',
        body: JSON.stringify({
          price: Number(v.price !== undefined ? v.price : sellingPrice),
          stock_quantity: Number(v.stock !== undefined ? v.stock : stockQuantity),
          sku_code: v.sku || baseSku,
          is_active: v.isActive !== false
        })
      });
    }

    // 2. Create new variants via POST /api/products/vendor/products/<pk>/variants/
    const newVariants = variants.filter(v => typeof v.id === 'string' && String(v.id).startsWith('VAR-'));
    if (newVariants.length > 0 || existingVariants.length === 0) {
      const variationAttrs = categoryAttributes.filter(a => a.is_variation_capable);
      const attributeValueMap = {};
      variationAttrs.forEach(attr => {
        const val = attributeValues[attr.id];
        if (Array.isArray(val) && val.length > 0) {
          const allowed = attr.allowed_values || attr.values || [];
          attributeValueMap[attr.id] = val.map(selectedValue => {
            const option = allowed.find(value =>
              String(value.id) === String(selectedValue) ||
              String(value.value || value.name || value).toLowerCase() === String(selectedValue).toLowerCase()
            );
            return option ? option.id : Number(selectedValue);
          });
        }
      });

      const variantPayload = variants.map(variant => ({
        attribute_value_ids: Object.fromEntries(
          Object.entries(variant.combinationMap || {}).map(([attributeId, selectedValue]) => {
            const attribute = variationAttrs.find(attr => String(attr.id) === String(attributeId));
            const allowed = attribute?.allowed_values || attribute?.values || [];
            const option = allowed.find(value =>
              String(value.id) === String(selectedValue) ||
              String(value.value || value.name || value).toLowerCase() === String(selectedValue).toLowerCase()
            );
            const valId = option ? option.id : Number(selectedValue);
            return [String(attributeId), valId];
          })
        ),
        sku_code: variant.sku,
        price: Number(variant.price || sellingPrice),
        stock_quantity: Number(variant.stock || stockQuantity),
      }));

      await apiRequest(`/api/products/vendor/products/${targetProductId}/variants/`, {
        method: 'POST',
        body: JSON.stringify({
          attribute_value_map: attributeValueMap,
          variants: variantPayload,
          base_sku: baseSku,
          base_price: Number(sellingPrice),
          base_stock: Number(stockQuantity),
        })
      });
    }
  };

  // Save Draft Action (Persists to real backend database row in DRAFT status)
  const handleSaveDraft = async () => {
    if (!selectedCategory || !selectedCategory.id) {
      setBackendSubmissionError("Choose a category");
      toast.error("Category Required", "Choose a category");
      categoryPickerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (!title.trim()) {
      toast.error("Title Required", "Please enter a product title before saving draft.");
      return;
    }

    setIsSavingDraft(true);
    setBackendSubmissionError(null);
    setAdditionalCategoriesError(null);
    setReviewInfoNotice(null);

    const generatedSlug = slug.trim() || title.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const productPayload = {
      category: selectedCategory.id,
      name: title.trim(),
      slug: generatedSlug,
      description: description || '',
      hsn_code: hsnCode || '',
      base_currency: 'INR',
      meta_title: metaTitle || '',
      meta_description: metaDescription || '',
      shipping_override_enabled: !inheritShippingPolicy,
      refund_warranty_override_enabled: !inheritReturnPolicy,
      official_brand: selectedOfficialBrandId ? Number(selectedOfficialBrandId) : null
    };
    if (isEditMode || additionalCategoriesTouched || additionalCategories.length > 0) {
      productPayload.additional_category_ids = additionalCategories.map((c) => c.id);
    }

    let productId = savedProductId;
    let savedProductResponse = null;
    try {
      if (productId) {
        // Update existing product row via PATCH /api/products/vendor/products/<pk>/
        savedProductResponse = await apiRequest(`/api/products/vendor/products/${productId}/`, {
          method: 'PATCH',
          body: JSON.stringify(productPayload)
        });
      } else {
        // Create new product row via POST /api/products/vendor/products/
        savedProductResponse = await apiRequest('/api/products/vendor/products/', {
          method: 'POST',
          body: JSON.stringify(productPayload)
        });
        productId = savedProductResponse.id;
        setSavedProductId(savedProductResponse.id);
      }

      // Persist attributes and variants via dedicated endpoints
      await persistProductAttributes(productId);
      await uploadPendingBrandAuthorization(productId);
      await persistProductVariants(productId);

      // Persist local backup
      const draftData = {
        title, brand, subtitle, description, baseSku, slug,
        mrp, sellingPrice, stockQuantity, attributeValues,
        weightKg, dimensions, countryOfOrigin, hsnCode, gstRate,
        metaTitle, metaDescription, savedProductId: productId, savedAt: new Date().toISOString()
      };
      localStorage.setItem('mytrikart_seller_product_draft', JSON.stringify(draftData));

      const infoMessage =
        savedProductResponse?.message ||
        savedProductResponse?.review_notice ||
        savedProductResponse?.detail;
      if (infoMessage && typeof infoMessage === 'string') {
        setReviewInfoNotice(infoMessage);
        toast.info('Review Notice', infoMessage);
      }
      toast.success("Draft Saved to Catalog", `Product draft #${productId} saved successfully.`);
    } catch (err) {
      console.error('Failed to save product draft:', err);
      const extraCatErr = err.data?.additional_category_ids;
      if (extraCatErr) {
        setAdditionalCategoriesError(
          Array.isArray(extraCatErr) ? extraCatErr.join(' ') : String(extraCatErr)
        );
      }
      let errMsg = err.message || 'Failed to save product draft row';
      if (err.data && typeof err.data === 'object') {
        errMsg = Object.entries(err.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ');
      }
      setBackendSubmissionError(`Draft Save Failed: ${errMsg}`);
      toast.error("Draft Save Failed", errMsg);
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Submit / Publish Listing Action (Wired to Real API Endpoints)
  const handleSubmitListing = async (e) => {
    e.preventDefault();
    setBackendSubmissionError(null);

    if (!selectedCategory || !selectedCategory.id) {
      setBackendSubmissionError("Choose a category");
      toast.error("Category Required", "Choose a category");
      categoryPickerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      return;
    }

    if ((brand.trim() || selectedOfficialBrandId) && !brandAuthDocument) {
      setBrandAuthError("Brand Authorization Document is required for any brand.");
      toast.error("Brand Authorization Required", "Add proof of authorization for this brand (PDF/JPEG/PNG, max 10 MiB) before submitting.");
      return;
    }

    if (validationErrors.length > 0) {
      setBackendSubmissionError(validationErrors[0]);
      toast.error("Incomplete Listing", validationErrors[0]);
      return;
    }

    setIsSubmitting(true);
    setAdditionalCategoriesError(null);
    setReviewInfoNotice(null);

    const generatedSlug = slug.trim() || title.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    // Step 1: Create or update product via POST/PATCH /api/products/vendor/products/
    const productPayload = {
      category: selectedCategory.id,
      name: title,
      slug: generatedSlug,
      description,
      hsn_code: hsnCode || '',
      base_currency: 'INR',
      meta_title: metaTitle || '',
      meta_description: metaDescription || '',
      shipping_override_enabled: !inheritShippingPolicy,
      refund_warranty_override_enabled: !inheritReturnPolicy,
      official_brand: selectedOfficialBrandId ? Number(selectedOfficialBrandId) : null
    };
    if (isEditMode || additionalCategoriesTouched || additionalCategories.length > 0) {
      productPayload.additional_category_ids = additionalCategories.map((c) => c.id);
    }

    let createdProduct = null;
    try {
      if (savedProductId) {
        createdProduct = await apiRequest(`/api/products/vendor/products/${savedProductId}/`, {
          method: 'PATCH',
          body: JSON.stringify(productPayload)
        });
      } else {
        createdProduct = await apiRequest('/api/products/vendor/products/', {
          method: 'POST',
          body: JSON.stringify(productPayload)
        });
        setSavedProductId(createdProduct.id);
      }

      const infoMessage =
        createdProduct?.message ||
        createdProduct?.review_notice ||
        createdProduct?.detail;
      if (infoMessage && typeof infoMessage === 'string') {
        setReviewInfoNotice(infoMessage);
        toast.info('Review Notice', infoMessage);
      }
      toast.info("Product Saved", `Product record ID #${createdProduct.id} ready for submission.`);
    } catch (err) {
      console.error('Failed to create bare product:', err);
      const extraCatErr = err.data?.additional_category_ids;
      if (extraCatErr) {
        setAdditionalCategoriesError(
          Array.isArray(extraCatErr) ? extraCatErr.join(' ') : String(extraCatErr)
        );
      }
      let errMsg = err.message || 'Failed to create product record';
      if (err.data && typeof err.data === 'object') {
        errMsg = Object.entries(err.data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ');
      }
      setBackendSubmissionError(`Product Creation Failed: ${errMsg}`);
      toast.error("Product Creation Failed", errMsg);
      setIsSubmitting(false);
      return;
    }

    // Step 2: Persist attributes via POST /api/products/vendor/products/<id>/attributes/
    try {
      await persistProductAttributes(createdProduct.id);
      await uploadPendingBrandAuthorization(createdProduct.id);
    } catch (err) {
      setBackendSubmissionError(`Could not save product specifications: ${JSON.stringify(err.data || err.message)}`);
      setIsSubmitting(false);
      return;
    }

    // Step 3: Persist variants via PATCH/POST
    try {
      await persistProductVariants(createdProduct.id);
    } catch (variantErr) {
      const detail = variantErr.data || variantErr.message;
      setBackendSubmissionError(`Could not save product variants: ${typeof detail === 'object' ? JSON.stringify(detail) : detail}`);
      setIsSubmitting(false);
      return;
    }

    // Step 4: Trigger Submit for Review via POST /api/products/vendor/products/<pk>/submit/
    try {
      const submitResult = await apiRequest(`/api/products/vendor/products/${createdProduct.id}/submit/`, {
        method: 'POST'
      });

      toast.success(
        "Listing Submitted Successfully!", 
        `Product #${createdProduct.id} is now ${submitResult.status || 'submitted'}.`
      );
      setIsSubmitting(false);
      navigate('/seller/products');
    } catch (submitErr) {
      console.warn('Backend Submit-for-Review rejected validation:', submitErr);
      
      let formattedError = submitErr.message || 'Submission rejected by server validation.';
      const errData = submitErr.data?.detail || submitErr.data;
      if (errData) {
        if (typeof errData === 'object' && errData.brand_authorization) {
          const msgs = errData.brand_authorization;
          formattedError = `Brand Authorization Error: ${Array.isArray(msgs) ? msgs.join(', ') : msgs}`;
        } else if (typeof errData === 'object') {
          formattedError = Object.entries(errData)
            .map(([field, msgs]) => `${field.toUpperCase()}: ${Array.isArray(msgs) ? msgs.join(', ') : msgs}`)
            .join(' | ');
        }
      }

      setBackendSubmissionError(formattedError);
      toast.error("Submission Validation Error", formattedError);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] flex flex-col text-[#1A2420] font-sans selection:bg-[#FF811A]/30 selection:text-[#FA661C]">
      
      {/* 1. Header Bar with Breadcrumbs & Fast Exit */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#EAE3DC] shadow-2xs px-4 sm:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          
          <div className="flex items-center space-x-3">
            <Link
              to="/"
              className="flex items-center btn-interactive shrink-0"
              aria-label="Return to Marketplace"
            >
              <img 
                src="/mytrikart-logo.png" 
                alt="MytriKart Logo" 
                className="h-7 sm:h-8 w-auto object-contain" 
              />
            </Link>

            <span className="text-[#EAE3DC] hidden sm:inline">|</span>

            <Link
              to="/seller/products"
              className="p-2 rounded-xl bg-[#FFFFFF] hover:bg-[#FFF3EC] border border-[#EAE3DC] text-[#FA661C] icon-interactive cursor-pointer"
              aria-label="Back to Products"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <div>
              <div className="flex items-center space-x-1.5 text-[10px] text-[#6B6058] mb-0.5">
                <Link to="/seller/dashboard" className="hover:underline">Seller Hub</Link>
                <ChevronRight className="w-3 h-3 text-[#EAE3DC]" />
                <Link to="/seller/products" className="hover:underline">Catalog</Link>
                <ChevronRight className="w-3 h-3 text-[#EAE3DC]" />
                <span className="font-bold text-[#FA661C]">
                  {isEditMode ? `Edit Product #${editProductId}` : 'Add Product Listing'}
                </span>
              </div>
              <h1 className="font-['Outfit'] font-extrabold text-lg sm:text-xl text-[#FA661C] leading-tight">
                {isEditMode ? `Edit Product Specification #${editProductId}` : 'Add New Product Listing'}
              </h1>
            </div>
          </div>

          <div className="flex items-center space-x-2.5">
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={isSavingDraft || isSubmitting}
              className="hidden sm:flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl border border-[#EAE3DC] bg-[#FFFFFF] hover:bg-[#FFF3EC] text-xs font-bold text-[#FA661C] btn-interactive cursor-pointer disabled:opacity-50"
            >
              {isSavingDraft ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FA661C]" />
              ) : (
                <Save className="w-3.5 h-3.5 text-[#FA661C]" />
              )}
              <span>{isSavingDraft ? 'Saving Draft...' : 'Save Draft'}</span>
            </button>

            <span className="text-[10px] font-black uppercase bg-[#FFF8F2] text-[#FA661C] border border-[#FF811A] px-2.5 py-1 rounded-full flex items-center space-x-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#FF811A]" />
              <span>Gold Merchant Verified</span>
            </span>
          </div>

        </div>
      </header>

      {/* 2. Main Page Layout (8-Col Main Form + 4-Col Side Governance Panel) */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        
        {/* Loading Edit Data Indicator */}
        {isLoadingEditData && (
          <div className="mb-6 p-4 bg-[#FFF3EC] border border-[#FF811A]/40 rounded-2xl flex items-center space-x-3 text-xs text-[#FA661C] font-bold animate-pulse">
            <Loader2 className="w-5 h-5 animate-spin text-[#FA661C]" />
            <span>Loading product details and category specifications...</span>
          </div>
        )}

        {/* Validation Error Alert Banner */}
        {backendSubmissionError && (
          <div className="mb-6 p-5 rounded-3xl bg-[#FDE8EA] border-2 border-[#D7263D] text-[#D7263D] shadow-sm flex items-start space-x-3.5 animate-fadeIn">
            <div className="p-2 rounded-2xl bg-white border border-[#D7263D]/40 text-[#D7263D] shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <h3 className="font-['Outfit'] font-extrabold text-sm text-[#D7263D]">
                Submission Incomplete — Please Review Details
              </h3>
              <p className="text-xs mt-1 font-medium leading-relaxed">
                {backendSubmissionError}
              </p>
              <p className="text-[11px] text-[#6B6058] mt-2 italic">
                Check the highlighted specifications and try submitting again.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Left / Center: Full Sequential Form (8 Cols on Desktop) */}
          <div className="lg:col-span-8 space-y-8">
            
            {reviewInfoNotice && (
              <div
                role="status"
                data-testid="review-info-notice"
                className="p-4 rounded-2xl bg-[#FFF8F2] border border-[#FF811A]/50 text-xs font-bold text-[#FA661C] flex items-center gap-2.5"
              >
                <Info className="w-4 h-4 shrink-0 text-[#FF811A]" />
                <span>{reviewInfoNotice}</span>
              </div>
            )}

            {/* Step 1: Category Selection */}
            <div ref={categoryPickerRef}>
              <CategoryPickerSection 
                selectedCategory={selectedCategory}
                onSelectCategory={handleSelectCategory}
                hasFilledAttributes={hasFilledAttributes}
                categoriesTree={categoriesTree}
                isLoadingCategories={isLoadingCategories}
              />
            </div>

            <AdditionalCategoriesSection
              mainCategory={selectedCategory}
              additionalCategories={additionalCategories}
              onAddCategory={(cat) => {
                setAdditionalCategoriesTouched(true);
                setAdditionalCategoriesError(null);
                setAdditionalRemovedNotice(null);
                setAdditionalCategories((prev) =>
                  prev.some((c) => String(c.id) === String(cat.id)) || prev.length >= 3
                    ? prev
                    : [...prev, cat]
                );
              }}
              onRemoveCategory={(catId) => {
                setAdditionalCategoriesTouched(true);
                setAdditionalCategoriesError(null);
                setAdditionalCategories((prev) => prev.filter((c) => String(c.id) !== String(catId)));
              }}
              categoriesTree={categoriesTree}
              error={additionalCategoriesError}
              removedNotice={additionalRemovedNotice}
            />

            {!selectedCategory ? (
              <div
                data-testid="choose-category-prompt"
                className="bg-white rounded-3xl border border-[#EAE3DC] p-6 text-center text-xs font-semibold text-[#6B6058]"
              >
                Choose a category to continue.
              </div>
            ) : (
              <>
                {/* Step 2: Dynamic Admin Attributes */}
                <DynamicAttributesSection 
                  selectedCategory={selectedCategory}
                  categoryAttributes={categoryAttributes}
                  isLoadingAttributes={isLoadingAttributes}
                  attributeValues={attributeValues}
                  onChangeAttribute={handleChangeAttribute}
                  onRequestNewValue={(attr) => setRequestModalAttr(attr)}
                  officialBrands={officialBrands}
                  selectedOfficialBrandId={selectedOfficialBrandId}
                  onOfficialBrandChange={handleOfficialBrandChange}
                  freeTextBrand={brand}
                  onChangeFreeTextBrand={setBrand}
                  onRequestBrand={() => setIsRequestBrandOpen(true)}
                  brandAuthDocument={brandAuthDocument}
                  onUploadBrandAuthDocument={handleUploadBrandAuthDocument}
                  isUploadingBrandAuth={isUploadingBrandAuth}
                  brandAuthError={brandAuthError}
                />

                {/* Step 3: Variants Matrix OR Single Price/Stock */}
                {variants.length > 0 ? (
                  <VariantGeneratorSection 
                    variants={variants}
                    onUpdateVariant={handleUpdateVariant}
                    onBulkApplyPrice={handleBulkApplyPrice}
                    onBulkApplyStock={handleBulkApplyStock}
                  />
                ) : (
                  <SinglePriceStockSection 
                    mrp={mrp}
                    setMrp={setMrp}
                    sellingPrice={sellingPrice}
                    setSellingPrice={setSellingPrice}
                    stockQuantity={stockQuantity}
                    setStockQuantity={setStockQuantity}
                    gstRate={gstRate}
                  />
                )}

                {/* Step 4: Product Identity & Narrative */}
                <ProductBasicInfoSection 
                  title={title}
                  setTitle={setTitle}
                  brand={brand}
                  setBrand={setBrand}
                  subtitle={subtitle}
                  setSubtitle={setSubtitle}
                  description={description}
                  setDescription={setDescription}
                  baseSku={baseSku}
                  setBaseSku={setBaseSku}
                />

                {/* Step 5: Studio Media Gallery */}
                <ProductMediaSection productId={savedProductId} />

                {/* Step 6: Shipping & Logistics */}
                <ShippingComplianceSection 
                  weightKg={weightKg}
                  setWeightKg={setWeightKg}
                  dimensions={dimensions}
                  setDimensions={setDimensions}
                  hsnCode={hsnCode}
                  setHsnCode={setHsnCode}
                  gstRate={gstRate}
                  setGstRate={setGstRate}
                  countryOfOrigin={countryOfOrigin}
                  setCountryOfOrigin={setCountryOfOrigin}
                  inheritShippingPolicy={inheritShippingPolicy}
                  setInheritShippingPolicy={setInheritShippingPolicy}
                  inheritReturnPolicy={inheritReturnPolicy}
                  setInheritReturnPolicy={setInheritReturnPolicy}
                />

                {/* Step 7: SEO Metadata */}
                <SeoMetadataSection 
                  metaTitle={metaTitle}
                  setMetaTitle={setMetaTitle}
                  metaDescription={metaDescription}
                  setMetaDescription={setMetaDescription}
                  title={title}
                  brand={brand}
                  sellingPrice={sellingPrice}
                />
              </>
            )}

          </div>

          {/* Right: Governance Status, Live Checklist & SLA Cards (4 Cols) */}
          <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
            
            {/* Listing Completion Checklist */}
            <div className="bg-white rounded-3xl border border-[#EAE3DC] p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#EAE3DC]">
                <h3 className="font-['Outfit'] font-extrabold text-sm text-[#FA661C]">
                  Listing Readiness Checklist
                </h3>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  validationErrors.length === 0 ? 'bg-[#FFF3EC] text-[#FA661C]' : 'bg-[#FDE8EA] text-[#D7263D]'
                }`}>
                  {validationErrors.length === 0 ? 'Form Ready' : `${validationErrors.length} Pending`}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between" data-testid="checklist-category-schema">
                  <span className="text-[#6B6058]">Category & Schema</span>
                  {selectedCategory ? (
                    <CheckCircle2 className="w-4 h-4 text-[#FA661C]" data-testid="checklist-category-done" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#D7263D]" data-testid="checklist-category-pending" />
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6B6058]">Required Specifications</span>
                  {selectedCategory && (categoryAttributes.length > 0 ? categoryAttributes : (selectedCategory?.attributes || []))
                    .filter(a => a.is_required || a.required)
                    .every(a => attributeValues[a.id]) ? (
                    <CheckCircle2 className="w-4 h-4 text-[#FA661C]" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#D7263D]" />
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6B6058]">Pricing & Variations ({variants.length > 0 ? `${variants.length} Variants` : 'Single'})</span>
                  {selectedCategory ? (
                    <CheckCircle2 className="w-4 h-4 text-[#FA661C]" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#D7263D]" />
                  )}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6B6058]">Product Identity & HSN</span>
                  {title && brand && description ? (
                    <CheckCircle2 className="w-4 h-4 text-[#FA661C]" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#D7263D]" />
                  )}
                </div>
              </div>
            </div>

            {/* Pending Attribute Governance Queue Widget */}
            <PendingRequestsSidebarWidget 
              onOpenGenericRequest={() => setRequestModalAttr(categoryAttributes[0] || selectedCategory?.attributes?.[0])}
            />

            {/* Merchant SLA Card */}
            <div className="bg-gradient-to-br from-[#FA661C] via-[#16523F] to-[#FA661C] text-[#FFFFFF] rounded-3xl p-5 border border-[#FF811A]/40 shadow-sm relative overflow-hidden text-xs">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#FF811A]/15 rounded-full blur-xl pointer-events-none" />
              
              <div className="relative z-10 space-y-2">
                <div className="flex items-center space-x-1.5 text-[#FF811A] font-bold uppercase tracking-wider text-[10px]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Verified Merchant Privilege</span>
                </div>
                <h4 className="font-['Outfit'] font-bold text-sm text-[#FFFFFF]">
                  Governance Review Integration
                </h4>
                <p className="text-[11px] text-[#FFFFFF]/80 leading-relaxed">
                  Submitted listings are reviewed in accordance with marketplace quality and catalog guidelines.
                </p>
              </div>
            </div>

          </div>

        </div>

      </main>

      {/* 3. Sticky Bottom Action Bar */}
      <StickyActionBar 
        onSaveDraft={handleSaveDraft}
        onSubmitListing={handleSubmitListing}
        isSubmitting={isSubmitting}
        isSavingDraft={isSavingDraft}
        validationErrors={validationErrors}
      />

      {/* 4. Request New Attribute Option Governance Modal */}
      <RequestValueModal 
        isOpen={Boolean(requestModalAttr)}
        onClose={() => setRequestModalAttr(null)}
        attribute={requestModalAttr}
        category={selectedCategory}
      />

      {/* 5. Request New Official Brand Governance Modal */}
      <RequestBrandModal 
        isOpen={isRequestBrandOpen}
        onClose={() => setIsRequestBrandOpen(false)}
        onRequestBrandSubmit={handleRequestBrandSubmit}
      />

    </div>
  );
}
