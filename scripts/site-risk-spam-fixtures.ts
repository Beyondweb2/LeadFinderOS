/* THE 8 LEADS PAUL SPOT-CHECKED (2026-12-06, docs/site-risk-spam-spotcheck.md): only Crosskeys (#2) and Drive Hart (#5) are real spam.
   Each fixture is the trigger taken from the live page (the quoted block, or the Wix font list in the form it appeared), so the old
   detector flagged all 8 and the fixed one flags exactly the 2 real ones. Used by scripts/site-compromise.test.ts. */
export interface SpamFixture { n: number; name: string; host: string; flag: boolean; why: string; html: string }
export const SPAM_SPOTCHECK: SpamFixture[] = [
  {
    "n": 1,
    "name": "A R Waines Electrical Ltd",
    "host": "arwelectrical.com",
    "flag": false,
    "why": "Wix font names as CSS text",
    "html": "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><div>.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}</div><h1>Electrician</h1></body></html>"
  },
  {
    "n": 2,
    "name": "Crosskeys Carpentry & Locksmiths",
    "host": "crosskeys-locksmiths.co.uk",
    "flag": true,
    "why": "REAL: hidden casino links to another domain",
    "html": "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><h1>Locksmith</h1><div style=\"display:none\"><a href=\"https://warungbatavia.online/btv168\">BTV168 Daftar</a> <a href=\"https://warungbatavia.online/login\">BTV168 Login</a> <a href=\"https://warungbatavia.online/link\">BTV168 Link Alternatif</a> <a href=\"https://warungbatavia.online/situs\">BTV168 Situs Slot</a></div></body></html>"
  },
  {
    "n": 3,
    "name": "Ctm Plumbing And Heating LTD.",
    "host": "ctmplumbingandheating.co.uk",
    "flag": false,
    "why": "Wix font names as CSS text",
    "html": "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><p>.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:20px} .srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:20px}</p><h1>Plumbing</h1></body></html>"
  },
  {
    "n": 4,
    "name": "Domestic Maintenance Solutions Limited",
    "host": "chrismorgan-dms.co.uk",
    "flag": false,
    "why": "Wix font names in a style attribute",
    "html": "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><ul class=\"font_8 wixui-rich-text__text\" style=\"font-family:helveticaneuew01-55roma, helveticaneuew02-55roma, helveticaneuew10-55roma, helveticaneuew31, &quot;helvetica neue&quot;, helvetica, arial, メイリオ, meiryo, &quot;ヒラギノ角ゴ pro w3&quot;, &quot;hiragino kaku gothic pro&quot;, sans-serif; font-size:15px; font-weight:bold; margin-left:0px; text-align:left; color:rgb(255, 64, 64);\">Our services</ul><ul class=\"font_8 wixui-rich-text__text\" style=\"font-family:helveticaneuew01-55roma, helveticaneuew02-55roma, helveticaneuew10-55roma, helveticaneuew31, &quot;helvetica neue&quot;, helvetica, arial, メイリオ, meiryo, &quot;ヒラギノ角ゴ pro w3&quot;, &quot;hiragino kaku gothic pro&quot;, sans-serif; font-size:15px; font-weight:bold; margin-left:0px; text-align:left; color:rgb(255, 64, 64);\">Our services</ul><ul class=\"font_8 wixui-rich-text__text\" style=\"font-family:helveticaneuew01-55roma, helveticaneuew02-55roma, helveticaneuew10-55roma, helveticaneuew31, &quot;helvetica neue&quot;, helvetica, arial, メイリオ, meiryo, &quot;ヒラギノ角ゴ pro w3&quot;, &quot;hiragino kaku gothic pro&quot;, sans-serif; font-size:15px; font-weight:bold; margin-left:0px; text-align:left; color:rgb(255, 64, 64);\">Our services</ul><ul class=\"font_8 wixui-rich-text__text\" style=\"font-family:helveticaneuew01-55roma, helveticaneuew02-55roma, helveticaneuew10-55roma, helveticaneuew31, &quot;helvetica neue&quot;, helvetica, arial, メイリオ, meiryo, &quot;ヒラギノ角ゴ pro w3&quot;, &quot;hiragino kaku gothic pro&quot;, sans-serif; font-size:15px; font-weight:bold; margin-left:0px; text-align:left; color:rgb(255, 64, 64);\">Our services</ul></body></html>"
  },
  {
    "n": 5,
    "name": "Drive Hart",
    "host": "drivehart.com",
    "flag": true,
    "why": "REAL: off-screen casino links to another domain",
    "html": "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><h1>Driving lessons</h1><div style=\"position: absolute; left: -7566px;\">Sichern Sie sich einfache Registrierung und schnelle Einzahlungen <a href=\"https://mythoswin-casino.at/\">Mythoswin Casino</a>, damit Ihre aufregenden Spielerlebnisse nie länger als nötig auf sich warten lassen und Gewinne.</div></body></html>"
  },
  {
    "n": 6,
    "name": "Driving Ambition",
    "host": "drivingambition.biz",
    "flag": false,
    "why": "its own lesson text (\"weekly slot\") with links to its own domain",
    "html": "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><div style=\"display:none\"><a href=\"http://www.drivingambition.biz/lessons\">last minute cancellations</a> <a href=\"http://www.drivingambition.biz/booking\">accepting a weekly slot lesson booking</a> <a href=\"http://www.drivingambition.biz/pay\">responsibility Payments in advance</a> <a href=\"http://www.drivingambition.biz/test\">booking the driving test Being test ready</a></div></body></html>"
  },
  {
    "n": 7,
    "name": "Star LDW Locksmith",
    "host": "christchurch-locksmith.co.uk",
    "flag": false,
    "why": "Wix font names in a style attribute",
    "html": "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><span style=\"font-family:arial,ｍｓ ｐゴシック,ms pgothic,돋움,dotum,helvetica,sans-serif;\" class=\"wixui-rich-text__text\">Locksmith</span><span style=\"font-family:arial,ｍｓ ｐゴシック,ms pgothic,돋움,dotum,helvetica,sans-serif;\" class=\"wixui-rich-text__text\">Locksmith</span><span style=\"font-family:arial,ｍｓ ｐゴシック,ms pgothic,돋움,dotum,helvetica,sans-serif;\" class=\"wixui-rich-text__text\">Locksmith</span><span style=\"font-family:arial,ｍｓ ｐゴシック,ms pgothic,돋움,dotum,helvetica,sans-serif;\" class=\"wixui-rich-text__text\">Locksmith</span><span style=\"font-family:arial,ｍｓ ｐゴシック,ms pgothic,돋움,dotum,helvetica,sans-serif;\" class=\"wixui-rich-text__text\">Locksmith</span><span style=\"font-family:arial,ｍｓ ｐゴシック,ms pgothic,돋움,dotum,helvetica,sans-serif;\" class=\"wixui-rich-text__text\">Locksmith</span><span style=\"font-family:arial,ｍｓ ｐゴシック,ms pgothic,돋움,dotum,helvetica,sans-serif;\" class=\"wixui-rich-text__text\">Locksmith</span><span style=\"font-family:arial,ｍｓ ｐゴシック,ms pgothic,돋움,dotum,helvetica,sans-serif;\" class=\"wixui-rich-text__text\">Locksmith</span></body></html>"
  },
  {
    "n": 8,
    "name": "Telford Plumbers",
    "host": "telford-plumbers.co.uk",
    "flag": false,
    "why": "Wix font names as CSS text",
    "html": "<!doctype html><html lang=\"en\"><head><title>x</title></head><body><div>.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{display:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}</div><h1>Plumbers</h1></body></html>"
  }
];
