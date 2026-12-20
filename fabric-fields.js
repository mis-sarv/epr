/* FABRIC MASTER FIELD LIST: ONE definition for the ERP Fabric Master (store-core.js, loaded before it in index.html / store-transfer.html) and the
   Fabric Master phone app (fabric-master.html). A column = one entry here (+ its SQL). Keys are the fabric_master columns.
     k key · l header (also the CSV / Excel header) · sub = full meaning printed under the header · g column group · t type (num / text / dd / tags)
     dd Dropdown Master key · showIf {k, v}: shown only while that field has that value (hidden = saved empty) · opt:1 = a shown showIf field is NOT compulsory
     unit:'KG' = the screens show "150 KG" but the database keeps the plain number (production / yarn planning calculate with it; CSV is the plain number too)
     alias = old CSV headers
   SB = Single Bed, DB = Double Bed; SP / DP / TP = Single / Double / Three Ply. */
(function(){
'use strict';
const F=[
  {k:'fabric_name',l:'FABRIC NAME',g:'ident',t:'num',req:1,step:'0.001',hint:'The fabric\'s weight code: 1.5, 2.2, 4.8 ... (unique together with UNIT)'},
  {k:'unit',l:'UNIT',g:'ident',t:'dd',dd:'erp_fabricUnit',req:1,hint:'The same fabric name can exist in both units; 1.8 UNIT 1 and 1.8 UNIT 2 are separate rows'},
  {k:'fabric_quality',l:'FABRIC QUALITY',g:'ident',t:'dd',dd:'erp_fabricQuality',req:1},
  {k:'raschel_gauge',l:'RASCHEL GUAGE',g:'ident',t:'num',hint:'16 ya 18'},

  {k:'raschel_roll_weight',l:'RASCHEL ROLL WEIGHT',g:'roll',t:'num',unit:'KG'},
  {k:'slitting_roll_weight',l:'SLITTING ROLL WEIGHT',g:'roll',t:'num',unit:'KG'},

  /* SB = Single Bed, DB = Double Bed; SP = Single Ply, DP = Double Ply, TP = Three Ply (only Double Bed has Three Ply: sql/FABRIC_DB_TP_MIGRATION.sql).
     `sub` is the full meaning printed under the short header. */
  {k:'sb_sp_weight',l:'SB-SP-WEIGHT',sub:'Single Bed · Single Ply',g:'wt',t:'num',hint:'Single Bed · Single Ply'},
  {k:'sb_dp_weight',l:'SB-DP-WEIGHT',sub:'Single Bed · Double Ply',g:'wt',t:'num',hint:'Single Bed · Double Ply'},
  {k:'db_sp_weight',l:'DB-SP-WEIGHT',sub:'Double Bed · Single Ply',g:'wt',t:'num',hint:'Double Bed · Single Ply'},
  {k:'db_dp_weight',l:'DB-DP-WEIGHT',sub:'Double Bed · Double Ply',g:'wt',t:'num',hint:'Double Bed · Double Ply'},
  {k:'db_tp_weight',l:'DB-TP-WEIGHT',sub:'Double Bed · Three Ply',g:'wt',t:'num',hint:'Double Bed · Three Ply'},

  {k:'sb_sp_repeat',l:'SB-SP-REPEAT',sub:'Single Bed · Single Ply',g:'rep',t:'num',hint:'Single Bed · Single Ply'},
  {k:'sb_dp_repeat',l:'SB-DP-REPEAT',sub:'Single Bed · Double Ply',g:'rep',t:'num',hint:'Single Bed · Double Ply'},
  {k:'db_sp_repeat',l:'DB-SP-REPEAT',sub:'Double Bed · Single Ply',g:'rep',t:'num',hint:'Double Bed · Single Ply'},
  {k:'db_dp_repeat',l:'DB-DP-REPEAT',sub:'Double Bed · Double Ply',g:'rep',t:'num',hint:'Double Bed · Double Ply'},
  {k:'db_tp_repeat',l:'DB-TP-REPEAT',sub:'Double Bed · Three Ply',g:'rep',t:'num',hint:'Double Bed · Three Ply'},

  {k:'sb_sp_pcs_printed',l:'SB-SP-PCS-PRINTED',sub:'Single Bed · Single Ply',g:'prn',t:'num',hint:'Single Bed · Single Ply'},
  {k:'sb_dp_pcs_printed',l:'SB-DP-PCS-PRINTED',sub:'Single Bed · Double Ply',g:'prn',t:'num',hint:'Single Bed · Double Ply'},
  {k:'db_sp_pcs_printed',l:'DB-SP-PCS-PRINTED',sub:'Double Bed · Single Ply',g:'prn',t:'num',hint:'Double Bed · Single Ply',alias:['DB-SP-PRINTED']},
  {k:'db_dp_pcs_printed',l:'DB-DP-PCS-PRINTED',sub:'Double Bed · Double Ply',g:'prn',t:'num',hint:'Double Bed · Double Ply',alias:['DB-DP-PRINTED']},
  {k:'db_tp_pcs_printed',l:'DB-TP-PCS-PRINTED',sub:'Double Bed · Three Ply',g:'prn',t:'num',hint:'Double Bed · Three Ply'},

  {k:'pyle',l:'PYLE',g:'yarn',t:'num'},
  {k:'pcpo_denier',l:'PC PO DENER',g:'yarn',t:'num',alias:['PC PO DENIER']},
  {k:'pcpo_filament',l:'PC PO FILAMENT',g:'yarn',t:'num'},
  {k:'pcpo_ends',l:'PC PO ENDS',g:'yarn',t:'num'},
  {k:'micro_denier',l:'MICRO DENIER',g:'yarn',t:'num'},
  {k:'micro_filament',l:'MICRO FILAMENT',g:'yarn',t:'num'},
  {k:'micro_ends',l:'MICRO ENDS',g:'yarn',t:'num'},
  {k:'pcpo_yarn_per_roll',l:'PC PO YARN REQUIRED PER ROLL',g:'yarn',t:'num'},
  /* PC PO / MICRO YARN REQUIRED AS PER ORDER and TOTAL YARN TO BE ORDER were taken off the screen on 2026-12-18 (the database columns and their old values stay; the seed list below keeps their place). */
  {k:'micro_yarn_per_roll',l:'MICRO YARN REQUIRED PER ROLL',g:'yarn',t:'num'},

  {k:'req_cutting_table_weight',l:'REQ. CUTTING TABLE WEIGHT',g:'pack',t:'num'},
  {k:'avg_sattan_weight',l:'AVG SATTAN WEIGHT',g:'pack',t:'num'},
  {k:'req_final_pcs_weight',l:'REQ. FINAL PCS WEIGHT',g:'pack',t:'num'},
  {k:'standard_bora_packing',l:'STANDARD BORA PACKING',g:'pack',t:'num'},
  {k:'bora_avg_weight',l:'1 BORA AVG WEIGHT',g:'pack',t:'num'},
  {k:'req_with_bora_weight',l:'REQ. WITH BORA WEIGHT',g:'pack',t:'num',alias:['REQ, WITH BORA WEIGHT']},

  /* The Excel had five separate columns, BRAND 1 ... BRAND 5. Here it is one
     text[]: no limit of five, and "which brands use this fabric" is answered
     from one place. In the CSV it goes back out comma-separated, so the sheet
     round-trips. */
  {k:'brands',l:'BRANDS',g:'link',t:'tags',hint:'Separate with commas; these are the BRAND 1..5 columns. Leave empty and the Brand Master link is worked out automatically.'},
  {k:'notes',l:'NOTES',g:'link',t:'text'},
];

/* ── process-wise sizes, grey stenter details, and the per Bed / Ply machine settings (sql/FABRIC_PROCESS_SETTINGS_MIGRATION.sql) ── */
const YN='erp_fbmYesNo';
F.push(
  {k:'after_raschel_size',l:'AFTER RASCHEL SIZE',g:'psz',t:'num'},
  {k:'after_slitting_size',l:'AFTER SLITTING SIZE',g:'psz',t:'num'},
  {k:'grey_stenter',l:'GREY STENTER',g:'psz',t:'dd',dd:YN,hint:'YES = the grey cloth goes through the stenter: its sizes and settings open'},
  {k:'after_stenter_size',l:'AFTER STENTER SIZE',g:'psz',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'after_grey_polish_size',l:'AFTER GREY POLISH SIZE',g:'psz',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'after_azer_size',l:'AFTER AZER SIZE',g:'psz',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'after_dryer_size',l:'AFTER DRYER SIZE',g:'psz',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'after_final_brushing_size',l:'AFTER FINAL BRUSHING SIZE',g:'psz',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'raising',l:'RAISING',g:'psz',t:'dd',dd:YN,hint:'YES = the cloth is raised: the sizes after raising open'},
  {k:'after_raising_size',l:'AFTER RAISING SIZE',g:'psz',t:'num',showIf:{k:'raising',v:'YES'},opt:1},
  {k:'after_final_polish_size',l:'AFTER FINAL POLISH SIZE',g:'psz',t:'num',showIf:{k:'raising',v:'YES'},opt:1},

  {k:'stenter_temp',l:'STENTER TEMP',g:'gst',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'top_blower_speed',l:'TOP BLOWER SPEED',g:'gst',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'bottom_blower_speed',l:'BOTTOM BLOWER SPEED',g:'gst',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'stenter_speed',l:'STENTER SPEED',g:'gst',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {k:'chain_size',l:'CHAIN SIZE',g:'gst',t:'num',showIf:{k:'grey_stenter',v:'YES'},opt:1}
);
const COMBOS=[['sb_sp','SB-SP','Single Bed · Single Ply'],['sb_dp','SB-DP','Single Bed · Double Ply'],['db_sp','DB-SP','Double Bed · Single Ply'],['db_dp','DB-DP','Double Bed · Double Ply'],['db_tp','DB-TP','Double Bed · Three Ply']];
/* STANDARDS (2026-12-18): Emboss, Grey Polish / Brushing and Final Finishing (below) have nothing to do with Bed Size or Ply: ONE standard set each */
F.push(
  {k:'emb_temp',l:'EMBOSS TEMP',g:'emb',t:'num'},
  {k:'emb_hold',l:'EMBOSS HOLDING TIME',g:'emb',t:'num'},
  {k:'gpl_brush_speed',l:'GREY BRUSHING SPEED',g:'gpl',t:'num'},
  {k:'gpl_polish_speed',l:'GREY POLISH SPEED',g:'gpl',t:'num'},
  {k:'gpl_polish_temp',l:'GREY POLISH TEMP',g:'gpl',t:'num'}
);
F.push(
  {k:'fin_brush_speed',l:'FINAL BRUSHING SPEED',g:'fin',t:'num'},
  {k:'fin_polish_speed',l:'FINAL POLISH SPEED',g:'fin',t:'num'},
  {k:'fin_polish_temp',l:'FINAL POLISH TEMP',g:'fin',t:'num'}
);

/* ── STENTER FINISH: which stage the finishing stenter runs after, and its machine settings (one standard set, no Bed / Ply) (sql/FABRIC_STENTER_FINISH_MIGRATION.sql) ── */
F.push({k:'stenter_finish_stage',l:'STENTER FINISH AFTER',g:'sfn',t:'dd',dd:'erp_fabricStenterFinish',hint:'After Dryer, After Raising or After Final: where the finishing stenter runs'});
F.push(
  {k:'sf_top_blower',l:'FINISH TOP BLOWER SPEED',g:'sfn',t:'num'},
  {k:'sf_bottom_blower',l:'FINISH BOTTOM BLOWER SPEED',g:'sfn',t:'num'},
  {k:'sf_temp',l:'FINISH STENTER TEMP',g:'sfn',t:'num'},
  {k:'sf_speed',l:'FINISH STENTER SPEED',g:'sfn',t:'num'},
  {k:'sf_chain',l:'FINISH CHAIN WIDTH',g:'sfn',t:'num'},
  {k:'sf_after_size',l:'AFTER FINISH STENTER',g:'sfn',t:'num'}
);

/* column groups = the sections of the table, the form and the phone app, in this order */
const G=[
  {g:'ident',l:'Identity',lock:1},
  {g:'roll', l:'Roll Weight'},
  {g:'psz',  l:'Process-wise Size'},
  {g:'gst',  l:'Grey Stenter Details',showIf:{k:'grey_stenter',v:'YES'},opt:1},
  {g:'sfn',  l:'Stenter Finish',off:1},
  {g:'wt',   l:'Pcs Weight (SB/DB × SP/DP/TP)'},
  {g:'rep',  l:'Repeat'},
  {g:'prn',  l:'Pcs Printed'},
  {g:'emb',  l:'Emboss Temp / Holding Time',off:1},
  {g:'gpl',  l:'Grey Polish / Brushing',off:1},
  {g:'fin',  l:'Final Finishing',off:1},
  {g:'yarn', l:'Yarn Planning', tab:'MD_FABRIC_YARN'},
  {g:'pack', l:'Cutting / Sattan / Bora'},
  {g:'link', l:'Brands & Notes'},
  {g:'rev',  l:'Revision', tab:'MD_REV_COLUMN'}
];
window.SARV_FAB_FIELDS_DEF=F;
window.SARV_FAB_GROUPS_DEF=G;
window.SARV_FAB_NEW_COLS=F.filter(f=>/^(after_|grey_stenter|raising|stenter_|top_blower|bottom_blower|chain_size|emb_|gpl_|fin_|sf_|stenter_finish|db_tp_)/.test(f.k)).map(f=>f.k);
/* the Dropdown Master's built-in lists of the boxes above (SARV_DROPDOWNS in store-core.js: KEEP IN STEP). The ERP shows the Dropdown Master rows when a key has rows, else these;
   the phone app does the same. */
window.SARV_FAB_DD_DEF={"erp_fabricStenterFinish":["AFTER DRYER","AFTER RAISING","AFTER FINAL"],"erp_fabricUnit":["UNIT 1","UNIT 2"],"erp_fabricQuality":["MINK","MINK PLUS","SUPERSOFT","SUPER CLOUDY","DIGITAL-350GSM","DIGITAL-450GSM"],"erp_fbmYesNo":["NO","YES","NA"]};
})();

/* ── NO CODE WORDS ON SCREEN (2026-12-18): SB-SP / SB-DP / DB-SP / DB-DP / DB-TP were hard to read and took room. Every Bed / Ply column now shows the plain words:
      short = what the table header / form label / app / PDF show (Pcs Weight, Repeat, Pcs Printed: the Bed + Ply in words; every other group: the setting, its Bed + Ply in `sub` under it)
      l     = the CSV / Excel header, in words and unique ("PCS WEIGHT - SINGLE BED SINGLE PLY"); the old code header stays an alias, so an old sheet still imports. ── */
(function(){
  const CW={sb_sp:'SINGLE BED SINGLE PLY',sb_dp:'SINGLE BED DOUBLE PLY',db_sp:'DOUBLE BED SINGLE PLY',db_dp:'DOUBLE BED DOUBLE PLY',db_tp:'DOUBLE BED THREE PLY'};
  const CS={sb_sp:'Single Bed · Single Ply',sb_dp:'Single Bed · Double Ply',db_sp:'Double Bed · Single Ply',db_dp:'Double Bed · Double Ply',db_tp:'Double Bed · Three Ply'};
  const M={weight:'PCS WEIGHT',repeat:'REPEAT',pcs_printed:'PCS PRINTED'};
  const MG={emb_temp:'EMBOSS TEMP',emb_hold:'EMBOSS HOLDING TIME',gpl_brush_speed:'GREY BRUSHING SPEED',gpl_polish_speed:'GREY POLISH SPEED',gpl_polish_temp:'GREY POLISH TEMP',
    fin_brush_speed:'FINAL BRUSHING SPEED',fin_polish_speed:'FINAL POLISH SPEED',fin_polish_temp:'FINAL POLISH TEMP',sf_top_blower:'FINISH TOP BLOWER SPEED',sf_bottom_blower:'FINISH BOTTOM BLOWER SPEED',
    sf_temp:'FINISH STENTER TEMP',sf_speed:'FINISH STENTER SPEED',sf_chain:'FINISH CHAIN WIDTH',sf_after_size:'AFTER FINISH STENTER'};
  window.SARV_FAB_FIELDS_DEF.forEach(f=>{
    let m=f.k.match(/^(sb_sp|sb_dp|db_sp|db_dp|db_tp)_(weight|repeat|pcs_printed)$/);
    if(m){ f.bp=m[1]; f.alias=(f.alias||[]).concat([f.l]); f.short=CS[m[1]].toUpperCase(); f.l=M[m[2]]+' - '+CW[m[1]]; f.sub=''; f.hint=M[m[2]]+' · '+CS[m[1]]; return; }
    
  });
  // every SIZE box (the process-wise sizes, chain size, the finishing stenter's chain width and size) is in CM: the screens add it, the saved number stays plain
  window.SARV_FAB_FIELDS_DEF.forEach(f=>{ if(/^(after_.*_size|chain_size|sf_chain|sf_after_size)$/.test(f.k)) f.unit='CM'; });
  window.SARV_FAB_GROUPS_DEF.forEach(g=>{ if(g.g==='wt')g.l='Pcs Weight'; });
})();
