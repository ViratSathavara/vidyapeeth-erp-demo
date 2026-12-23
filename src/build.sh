#!/bin/bash
cd "$(dirname "$0")"
{
echo '<title>Karve Trust ERP</title>'
echo '<style>'; cat style.css npcte.css theme.css; echo '</style>'
echo '<div id="root"></div><div id="layer"></div><div id="dlg"></div>'
echo '<script>'; cat p1_core.js p1b_notify.js p2a_ui.js p1a_trust.js p2c_datepick.js p2_shell.js p2e_login.js p3_students.js p4_fees.js p4c_assets.js p4a_pdf.js p4b_mail_tail.js p4d_cash.js p4e_verify.js p6_admin.js p6c_sign.js p7_pwa.js p8_dashboard.js p8b_export.js p6d_notify.js; echo '</script>'
} > demo.html
