/* BRAND MASTER FIELD LIST: ONE definition for the ERP Brand Master (store-core.js, loaded before it in index.html / store-transfer.html) and the Brand Master
   phone app (brand-master.html). Same entry format as fabric-fields.js. A column = one entry here (+ its SQL). */
(function(){
'use strict';
const F=[
  /* ONE table with the Packing Quality list since sql/BRAND_ITEM_MERGE_MIGRATION.sql: ITEM CODE = the
     packing Quality, SLAVE PACKING STANDARD QUANTITY (packing_pcs) = its Std Pcs. ITEM CODE is LOCKED after
     it is created (sarvFbmOpenForm_ / sarvFbmSaveForm, and the server trigger brand_master_lock_):
     packing orders / slips keep the name as text. */
  {k:'item_code',l:'ITEM CODE',g:'ident',t:'text',req:1,uc:1,hint:'Brand / SKU ka naam — unique. Also the Packing Quality; cannot be changed later.'},
  /* ctr:1: this column is centred in the table (header too). Used here
     because its value is a small number chip, and stuck to the left it
     looked glued to the neighbouring column. */
  {k:'fabric_name',l:'FABRIC NAME',g:'ident',t:'fab',req:1,ctr:1,hint:'A Fabric Master row; the list comes from there'},
  {k:'category',l:'CATEGORY',g:'ident',t:'dd',dd:'erp_brandCategory',req:1},
  {k:'sku_type',l:'SKU TYPE',g:'ident',t:'dd',dd:'erp_brandSkuType',req:1,
   hint:'SARV-SECOND / MENDING / BORDERCUT: only Item Code, Category, Bed Size, Blanket Ply, Slave Packing Type, Slave Packing Std Qty and Master Packing Type are compulsory'},
  {k:'blanket_weight',l:'BLANKET WEIGHT',g:'ident',t:'num',step:'0.001'},

  {k:'size',l:'SIZE',g:'spec',t:'dd',dd:'erp_brandSize'},
  {k:'bed_size',l:'BED SIZE',g:'spec',t:'dd',dd:'erp_brandBedSize'},
  {k:'blanket_ply',l:'BLANKET PLY',g:'spec',t:'dd',dd:'erp_brandPly'},
  /* Sattan raises two separate questions, hence two columns:
       SATTAN SIZE - how many inches (4 / 5 / 6 INCH SATTAN)
       SATTAN TYPE - which grade (STANDARD / PREMIUM)
     This used to be one column holding mixed values like
     "5 INCH SATTAN-NORMAL" (size and grade together). Now they are separate,
     so a question like "all PREMIUM brands" can be answered with a filter.
     Old CSV / Excel files used the header "SATTAN", which is why it is an alias. */
  {k:'sattan',l:'SATTAN SIZE',g:'spec',t:'dd',dd:'erp_brandSattan',alias:['SATTAN'],
   hint:'Kitne inch ka sattan — 4 / 5 / 6 INCH. Grade alag column me (SATTAN TYPE).'},
  {k:'sattan_type',l:'SATTAN TYPE',g:'spec',t:'dd',dd:'erp_brandSattanType',
   hint:'Sattan ka grade — STANDARD ya PREMIUM'},
  {k:'moq',l:'MOQ',g:'spec',t:'num',hint:'Minimum order qty (pcs)'},
  {k:'emboss',l:'Emboss',g:'spec',t:'dd',dd:'erp_fbmYesNo'},

  /* ── Packing 1 / Packing 2 ───────────────────────────────────────
     One brand can be packed in two ways (e.g. MONARCH: bag packing and gift
     box packing), so the whole packing set appears TWICE. Packing 1 = the
     main / default way (the same four Excel columns with the same headers;
     the old sheet still imports directly).
     Packing 2 = the second way, and can be left empty.

     In the table the Packing 2 chips are OFF BY DEFAULT (`off:1` on the
     group), because for most brands it stays empty; but it always shows in
     the form, and pressing the chip brings it into the table too. */
  /* PACKING PCS is separate for each packing: the same brand can go 20 to a
     Bora and 1 to a Gift Box. The Order Form's Packing (pcs/pack) picks one
     of these by the Pack Type: if the Pack Type matches MASTER PACKING TYPE 2
     (and not Packing 1), PACKING PCS 2, otherwise PACKING PCS. The column
     `packing_pcs` is the same old one; the data stays as it was.

     There used to be an "Order Form Rates" group here (price per kg + seven
     trim rates, separate for every brand). It was removed: a trim's rate
     belongs to the MATERIAL, not the brand. It is now in the Trims & Packing
     Rate master (SARV_TRIMRATE_FIELDS), and price/kg is decided on the order. */
  /* Label = the Order Form's "Slave Packing Standard Qty". The old CSV header
     "PACKING PCS" is an alias, so old sheets keep importing.
     Order (in both packings): SLAVE PACKING TYPE → SLAVE PACKING STANDARD
     QUANTITY → MASTER PACKING TYPE. The "MASTER / SLAVE PACKING REQUIRED"
     YES/NO columns were removed (BRAND_PACKING_CLEANUP_MIGRATION.sql): if the
     Type is filled in, packing applies; empty / NA means it doesn't. */
  {k:'slave_pack_type',l:'SLAVE PACKING TYPE',g:'pack1',t:'dd',dd:'erp_brandSlavePackType'},
  {k:'packing_pcs',l:'SLAVE PACKING STANDARD QUANTITY',g:'pack1',t:'num',alias:['PACKING PCS'],
   hint:'Packing 1 — ek slave pack me kitne pcs (Order Form ka Slave Packing Standard Qty)'},
  {k:'master_pack_type',l:'MASTER PACKING TYPE',g:'pack1',t:'dd',dd:'erp_brandMasterPackType'},
  /* showIf: shown in the form only when MASTER PACKING TYPE = OUTER BOX, and
     REQUIRED then (sarvFbmShowIf_). When hidden it saves as null.
     YES = an "OUTER BOX BORA" row in the Order Form's Bags & Trims (when the
     order uses this packing). It used to be in the Materials group. */
  {k:'outer_box_bora',l:'OUTER BOX BORA',g:'pack1',t:'dd',dd:'erp_fbmYesNo',showIf:{k:'master_pack_type',v:'OUTER BOX'},
   hint:'YES = Order Form › Bags & Trims me "OUTER BOX BORA" row. Rate: Trims & Packing Rate › OUTER BOX BORA.'},

  /* No alias needed: the CSV header match is "normalised" (spaces / brackets
     / dashes / case all ignored), so "MASTER PACKING TYPE 2", "MASTER PACKING
     TYPE (2)" and "MASTER PACKING TYPE-2" all land on the same column. */
  {k:'slave_pack_type_2',l:'SLAVE PACKING TYPE 2',g:'pack2',t:'dd',dd:'erp_brandSlavePackType'},
  {k:'packing_pcs_2',l:'SLAVE PACKING STANDARD QUANTITY 2',g:'pack2',t:'num',alias:['PACKING PCS 2'],
   hint:'Packing 2: how many pcs in one slave pack. If the order\'s Slave Packing Type is MASTER PACKING TYPE 2, the Order Form uses this.'},
  {k:'master_pack_type_2',l:'MASTER PACKING TYPE 2',g:'pack2',t:'dd',dd:'erp_brandMasterPackType'},
  {k:'outer_box_bora_2',l:'OUTER BOX BORA 2',g:'pack2',t:'dd',dd:'erp_fbmYesNo',showIf:{k:'master_pack_type_2',v:'OUTER BOX'},
   hint:'YES = when the order uses Packing 2, an "OUTER BOX BORA" row in Bags & Trims.'},

  /* ── The Order Form's 6 old Bags & Trims rows + FOAM ───────────
     These seven columns come from `BRAND_TRIMS_MIGRATION.sql`.

     These six used to exist in the Brand Master only as RATES (label_price,
     bore_price ...); "is this material used on this brand?" was never
     written anywhere, and the Order Form showed all six rows on every brand,
     whether used or not. Now the whole Bags & Trims list is decided here:
     a row is created only for YES.

     Note: `tag` and `tag_1` are TWO separate columns (if both are YES, both
     rows appear). Whether the Order Form's old "Tag" row and the Excel's
     "TAG 1" are the same thing varies brand by brand, so they weren't
     merged. Set whichever isn't needed to NO.
     `foam` has no rate column; its cost is filled in on the order. */
  /* The LABEL, BORE and OUTER BOX columns were removed (with a backup:
     BRAND_PACKING_CLEANUP / BRAND_OUTER_BOX_MIGRATION.sql). OUTER BOX BORA
     is now in Packing 1 / 2 (when Master Packing Type = OUTER BOX). */
  /* The plain TAG column was taken off the form (2027-01-02, not in use): TAG 1 / 2 / 3 are the tags. The database column and its old values stay. */
  {k:'bag',l:'BAG',g:'trims',t:'dd',dd:'erp_fbmYesNo',hint:'Rate: Trims & Packing Rate › BAG'},
  {k:'inner_box',l:'INNER BOX',g:'trims',t:'dd',dd:'erp_fbmYesNo',hint:'Rate: Trims & Packing Rate › INNER BOX'},
  {k:'foam',l:'FOAM',g:'trims',t:'dd',dd:'erp_fbmYesNo',
   hint:'Rate: Trims & Packing Rate › FOAM'},

  {k:'micro_label',l:'MICRO LABEL',g:'trims',t:'dd',dd:'erp_fbmYesNo'},
  {k:'small_label',l:'SMALL LABEL',g:'trims',t:'dd',dd:'erp_fbmYesNo'},
  {k:'big_label',l:'BIG LABEL',g:'trims',t:'dd',dd:'erp_fbmYesNo'},
  {k:'tag_1',l:'TAG 1',g:'trims',t:'dd',dd:'erp_fbmYesNo'},
  {k:'tag_2',l:'TAG 2',g:'trims',t:'dd',dd:'erp_fbmYesNo'},
  /* In the Excel two columns were both named "TAG 2"; the third is TAG 3.
     CSV import also recognises the old header (alias). */
  {k:'tag_3',l:'TAG 3',g:'trims',t:'dd',dd:'erp_fbmYesNo',alias:['TAG 2_2','TAG 2 (2)']},
  {k:'dori',l:'DORI',g:'trims',t:'dd',dd:'erp_fbmYesNo'},
  {k:'insert_card',l:'INSERT CARD',g:'trims',t:'dd',dd:'erp_fbmYesNo'},
  {k:'barcode_sticker',l:'BARCODE STICKER',g:'trims',t:'dd',dd:'erp_fbmYesNo'},
  {k:'notes',l:'NOTES',g:'spec',t:'text'},
];

/* column groups = the sections of the table, the form and the phone app, in this order (tab = the ERP Tab Visibility key of the group) */
const G=[
  {g:'ident',l:'Identity',lock:1},
  {g:'spec', l:'Specification'},
  {g:'pack1',l:'Packing 1', tab:'MD_BRAND_PACKING'},
  /* off:1: the chip is OFF by default in the table. In the form this group is always shown; `off` is only the column chips' starting state. */
  {g:'pack2',l:'Packing 2', tab:'MD_BRAND_PACKING', off:1},
  {g:'trims',l:'Labels / Tags / Trims', tab:'MD_BRAND_PACKING'},
  {g:'rev',  l:'Revision', tab:'MD_REV_COLUMN'}
];
/* ── LINKED STORE ITEMS (2027-01-02, sql/BRAND_TRIM_ITEMS_MIGRATION.sql) ──────────────────────────────
   Every material of the Labels / Tags / Trims (and Outer Box Bora) answered YES gets a second box right after it:
   the Item Master item (category PACKING MATERIAL or TRIMS) that material is on this brand. The box shows only while the
   YES / NO box says YES (showIf) and is never compulsory (opt:1). The value is the ITEM'S ID (column <slot>_item, uuid ->
   items.id, set null when the item is deleted), shown everywhere by the item's name (type 'item').
   Trims & Packing Material Manager reads them: a sheet row of that material (Item Description + category) gets this item as
   its Store Standard Name by itself. A new material = one name in ITEM_SLOTS + its <slot>_item column in the SQL. */
const ITEM_SLOTS=['bag','inner_box','foam','micro_label','small_label','big_label','tag_1','tag_2','tag_3','dori','insert_card','barcode_sticker','outer_box_bora','outer_box_bora_2'];
ITEM_SLOTS.forEach(slot=>{
  const i=F.findIndex(f=>f.k===slot); if(i<0) return;
  const base=F[i];
  F.splice(i+1,0,{k:slot+'_item',l:base.l+' · STORE ITEM',g:base.g,t:'item',cats:['PACKING MATERIAL','TRIMS'],showIf:{k:slot,v:'YES'},opt:1,
    hint:'Item Master item (Packing Material / Trims) this material is on this brand. The Trims & Packing Material Manager fills its Store Standard Name from it.'});
});
window.SARV_BR_FIELDS_DEF=F;
window.SARV_BR_GROUPS_DEF=G;
/* the Dropdown Master's built-in lists of the boxes above (SARV_DROPDOWNS in store-core.js: KEEP IN STEP). The ERP shows the Dropdown Master rows when a key has rows, else these;
   the phone app does the same. */
window.SARV_BR_DD_DEF={"erp_fbmYesNo":["NO","YES","NA"],"erp_brandCategory":["MINK","MINK PLUS","SUPER CLOUDY","SUPER SOFT"],"erp_brandSkuType":["SARV-FIRST","SARV-SECOND","SARV-MENDING","SARV-BORDERCUT","OTHER-BRAND"],"erp_brandSize":["150*200 CM","150*205 CM","150*210 CM","150*220 CM","160*220 CM","200*225 CM","205*230 CM","210*230 CM","220*240 CM","225 CMx45 MTR"],"erp_brandBedSize":["CARPET SIZE","DOUBLE BED","SINGLE BED"],"erp_brandPly":["SINGLE PLY","DOUBLE PLY","THREE PLY"],"erp_brandSattan":["4 INCH SATTAN","5 INCH SATTAN","6 INCH SATTAN","NA"],"erp_brandSattanType":["STANDARD","PREMIUM"],"erp_brandSlavePackType":["BORA","BALE","BOX","BAG","INNER BOX","LOOSE PCS","NA"],"erp_brandMasterPackType":["BALE","BORA","OUTER BOX","ROLL","NA"]};
})();
