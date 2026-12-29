import {cf105QualitySections} from './cf105Quality';
const escapeText=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]||char));
/** Customer-facing quality rows, escaped for HTML and legible in email clients. */
export function renderCF105QualityEmail(data:Record<string,any>):string{
 return cf105QualitySections(data).map(section=>`
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px;border:1px solid #dbe3ea">
      <tr><td colspan="2" style="padding:12px 14px;background:#eef4f8;color:#003f7f;font-size:14px;font-weight:bold">${escapeText(section.title)}</td></tr>
      ${section.rows.map(row=>`<tr>
        <td style="padding:10px 12px;border-top:1px solid #e5e7eb;width:38%;font-weight:bold;font-size:12px;color:#374151">${escapeText(row.label)}</td>
        <td style="padding:10px 12px;border-top:1px solid #e5e7eb;font-size:13px;color:#1f2937;word-break:break-word">${escapeText(row.value).replace(/\n/g,'<br>')}</td>
      </tr>`).join('')}
    </table>`).join('');
}
