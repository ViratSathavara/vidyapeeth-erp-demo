#!/bin/bash
cd "$(dirname "$0")"
{
echo '<title>NPCTE ERP</title>'
echo '<style>'; cat style.css npcte.css trust.css; echo '</style>'
echo '<div id="root"></div><div id="layer"></div><div id="dlg"></div>'
echo '<script>'; cat trust.js trust-ui.js; echo 'if(new URLSearchParams(location.search).get("office")!=="1"){trustDemo()}else{(function(){'; cat p0b_gate.js p1_core.js p1b_notify.js p2a_ui.js p2c_datepick.js p2_shell.js p3_students.js p4_fees.js p4c_assets.js p4a_pdf.js p4b_mail_tail.js p4d_cash.js p6_admin.js p6c_sign.js p6b_student.js p7_pwa.js p8_dashboard.js p8b_export.js p6d_notify.js; echo '})();}'; echo '</script>'
} > demo.html
