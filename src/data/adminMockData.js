export const ADMIN_NAV_GROUPS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    iconName: 'LayoutDashboard',
    isSingle: true
  },
  {
    id: 'catalog',
    label: 'Catalog',
    iconName: 'Boxes',
    items: [
      { id: 'products', label: 'Product Management', desc: 'Review, approve, or reject vendor product submissions in moderation queue.' },
      { id: 'product-imports', label: 'Product imports', desc: 'Read-only view of seller bulk CSV product import jobs and row results.' },
      { id: 'category-import', label: 'Category import', desc: 'Upload CSV category trees with attributes, preview planned hierarchy, and activate new categories.' },
      { id: 'catalog-schema', label: 'Category & Schema Management', desc: 'Category hierarchy, dynamic specification attributes, and allowed dropdown values.' },
      { id: 'brands', label: 'Brand Management', desc: 'Review and verify vendor brand requests.' }
    ]
  },
  {
    id: 'people',
    label: 'People & Merchants',
    iconName: 'Users2',
    items: [
      { id: 'customers', label: 'Customer Management', desc: 'View registered customer profiles, account details, and status.' },
      { id: 'vendors', label: 'Vendor & Seller Hub', desc: 'Vendor onboarding review, GSTIN verification, and store approval.' },
      { id: 'staff', label: 'Staff & Role Permissions', desc: 'View admin staff accounts, permissions, and active status.' }
    ]
  },
  {
    id: 'orders',
    label: 'Orders & Fulfillment',
    iconName: 'Truck',
    items: [
      { id: 'order-ops', label: 'Order Management', desc: 'Order tracking and status updates across marketplace orders.' },
      { id: 'delivery-packaging-fees', label: 'Delivery and Packaging Fees', desc: 'Schedule currency-specific delivery fee thresholds, flat delivery charges, and per-parcel packaging fees.' },
      { id: 'rma', label: 'Returns, Refunds & RMA', desc: 'Review RMA return requests, inspection decisions, and refund approvals.' }
    ]
  },
  {
    id: 'warehouse',
    label: 'Warehouse',
    iconName: 'Boxes',
    items: [
      { id: 'warehouse', label: 'Warehouse & Managers', desc: 'Manage warehouses, manager setup invites, warehouse assignments, and audit logs.' },
      { id: 'warehouse-rate-cards', label: 'Rate Cards', desc: 'Review submitted warehouse rate cards, approve or reject with audit reason, and run read-only storage estimates.' },
      { id: 'warehouse-shipments', label: 'Warehouse Shipments', desc: 'Inspect warehouse pick, pack, label, dispatch, and delivery shipments and event logs.' },
      { id: 'warehouse-stock-reconciliation', label: 'Stock Reconciliation', desc: 'Inspect per-variant and warehouse stock reconciliation report and apply superuser seller stock corrections.' },
      { id: 'warehouse-hub-assignments', label: 'Hub Assignments & Handovers', desc: 'Assign platform hubs to sellers and inspect needs-hub and overdue seller handovers.' },
      { id: 'warehouse-returns', label: 'Warehouse Returns', desc: 'Inspect and receive customer return requests at platform hubs.' }
    ]
  },
  {
    id: 'finance',
    label: 'Finance & Settlement',
    iconName: 'Landmark',
    items: [
      { id: 'settlement-calc', label: 'Settlement Management', desc: 'Calculated gross sales, commission, logistics fees, vendor payout batches, and settlement summaries.' },
      { id: 'withdrawals', label: 'Vendor Withdrawals', desc: 'Review vendor withdrawal requests, bank payout details, and approval decisions.' },
      { id: 'tax', label: 'Tax & GSTIN Management', desc: 'GST rate rules, TCS/TDS withholding compliance, and jurisdiction summary reports.' },
      { id: 'commission', label: 'Commission Matrix', desc: 'Category and tier-based commission rate matrix configuration.' },
      { id: 'wallets', label: 'Wallet Central', desc: 'Vendor settlement wallets, payout status, and ledger balances.' }
    ]
  },
  {
    id: 'insights',
    label: 'Insights & Reports',
    iconName: 'BarChart3',
    items: [
      { id: 'report-center', label: 'Reports', desc: 'Run and download Sales & Orders and Tax supporting reports.' },
      { id: 'reports', label: 'Analytics & Financial BI', desc: 'Real-time sales analytics, revenue metrics, and financial report summaries.' }
    ]
  },
  {
    id: 'platform',
    label: 'Promotions & Content',
    iconName: 'ShieldAlert',
    items: [
      { id: 'advertising', label: 'Seller Advertising', desc: 'Review seller advertisements, record superuser manual credits, reverse payments, and inspect ledger reconciliation.' },
      { id: 'coupons', label: 'Coupons & Vouchers', desc: 'Configure discount promo codes, flash vouchers, usage caps, and validity windows.', badge: 'Active' },
      { id: 'cms', label: 'CMS & Homepage Builder', desc: 'Manage static pages, layout blocks, and promotional banner assets.' },
      { id: 'announcements', label: 'Vendor Announcements', desc: 'Create, schedule, publish, and archive plain-text in-app notices for vendors.' }
    ]
  }
];

