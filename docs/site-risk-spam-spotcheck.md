# Site risk: hidden-spam spot-check (2026-12-06)

ALL 8 leads (not archived) that have a HIGH hidden-spam finding. You asked for 20; only 8 exist today. Open each site and look at the page source (or view it with styles off) to see whether the quoted block is really spam or a false alarm. The detector is unchanged; these findings are held back from the website check page until you have checked.

> Note on #1 before you look: its "Japanese characters" are Japanese font names inside the page's CSS (Meiryo, Hiragino), so it looks like a false alarm. Casino links hidden with display:none (#2) look real. Check the rest by eye.

## 1. A R Waines Electrical Ltd
- Website: https://www.arwelectrical.com/
- What we said: The homepage contains 72 Japanese characters although the page is not in Japanese.
- Evidence quoted: Page language is "en"; text found near: lay:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{flex-shrink:0;margin-inline
- Real spam? yes / no (Paul)

## 2. Crosskeys Carpentry & Locksmiths
- Website: http://www.crosskeys-locksmiths.co.uk/
- What we said: The homepage contains hidden links to casino or betting that a visitor cannot see.
- Evidence quoted: A block hidden with the style "display:none" contains: BTV168 Daftar BTV168 Login BTV168 Link BTV168 Link Alternatif BTV168 Situs BTV168 Situs Slot BTV168 (links to warungbatavia.online)
- Real spam? yes / no (Paul)

## 3. Ctm Plumbing And Heating LTD.
- Website: https://www.ctmplumbingandheating.co.uk/
- What we said: The homepage contains 45 Japanese characters although the page is not in Japanese.
- Evidence quoted: Page language is "en"; text found near: lay:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:var(--Fieldset3504736099-error-margin-top);min-height:va
- Real spam? yes / no (Paul)

## 4. Domestic Maintenance Solutions Limited
- Website: https://www.chrismorgan-dms.co.uk/
- What we said: The homepage contains 27 Japanese characters although the page is not in Japanese.
- Evidence quoted: Page language is "en"; text found near: eticaneuew31, "helvetica neue", helvetica, arial, メイリオ, meiryo, "ヒラギノ角ゴ pro w3", "hiragino kaku gothic pro", sans-serif; font-size:15px; font-weight:bold; margin-left:0px; text-align:left; c
- Real spam? yes / no (Paul)

## 5. Drive Hart
- Website: http://drivehart.com/
- What we said: The homepage contains hidden links to casino or betting that a visitor cannot see.
- Evidence quoted: A block hidden with the style "position: absolute; left: -7566px;" contains: Sichern Sie sich einfache Registrierung und schnelle Einzahlungen Mythoswin Casino , damit Ihre aufregenden Spielerlebnisse nie länger als nötig auf sich warten lassen und Gewinne. (links to mythoswin-casino.at)
- Real spam? yes / no (Paul)

## 6. Driving Ambition
- Website: http://www.drivingambition.biz/
- What we said: The homepage contains hidden links to casino or betting that a visitor cannot see.
- Evidence quoted: A block hidden with the style "display:none" contains: last minute cancellations accepting a weekly slot lesson booking responsibility Payments in advance booking the driving test Being test ready (links to drivingambition.biz)
- Real spam? yes / no (Paul)

## 7. Star LDW Locksmith
- Website: https://christchurch-locksmith.co.uk/
- What we said: The homepage contains 228 Japanese characters although the page is not in Japanese.
- Evidence quoted: Page language is "en"; text found near: ="wixui-rich-text__text"> <span style="font-weight:normal;" cla
- Real spam? yes / no (Paul)

## 8. Telford Plumbers
- Website: https://www.telford-plumbers.co.uk/
- What we said: The homepage contains 72 Japanese characters although the page is not in Japanese.
- Evidence quoted: Page language is "en"; text found near: lay:flex;font-family:Madefor,Helvetica Neue,Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif;font-size:14px;line-height:1.4;margin-top:8px;min-height:20px}.srfS_dD{flex-shrink:0;margin-inline
- Real spam? yes / no (Paul)


---

## Follow-up 2026-12-06: the 3 extra leads, the redirect flags, and the final verdict

All 3 extra "hidden spam" leads were the same false alarm as items 1, 2, 4, 7 and 8: Wix pages carry Japanese font names
(メイリオ, ヒラギノ角ゴ) in their CSS, and the old detector counted them as text. **None is real.** Their stored flags predated the
fix; the fixed detector, run on the live pages, finds nothing.

| Lead | Website | What the old check said | Evidence (live page) | Verdict |
|---|---|---|---|---|
| A. H. M. Electrical | http://www.ahmelectrical.co.uk/ | 27 Japanese characters | `font-family:Helvetica,Arial,メイリオ,meiryo,ヒラギノ角ゴ pro w3,hiragino kaku gothic pro,sans-serif` inside CSS | **False**, cleared (re-checked clean) |
| Cable Doctors Electric | https://www.cabledoctors.co.uk/ | 27 Japanese characters | the same Wix font list | **False**, cleared |
| Maidenhead Plumbing Services ltd | https://www.maidenheadplumbingservices.co.uk/ | 54 Japanese characters | the same Wix font list | **False**, cleared |

Telford Plumbers (item 8) could not be re-checked by `crawl-check` (these Wix pages are 1.2 to 1.7 MB and the function hits the compute
limit, error 546, even one at a time with long gaps). Its flag was removed by re-judging the LIVE homepage with the fixed detector
(`findHiddenSpam` + `findRedirectScripts` find nothing) and recomputing the level from the findings that remain.

### Redirect flags (9 UK leads): all false, detector fixed

Every "redirect script" flag was an ordinary old script, not a redirect: the `document.write(unescape("%3Cscript src='"+host+"..."))`
protocol-switch idiom (Google Analytics ga.js, jQuery from ajax.googleapis.com, the Comodo trust logo), an iframe wrapper
(`document.write(unescape("%3Ciframe id=fb_iframe src=Name.php..."))`), and an email-address scrambler (`__eae_decode`, runs only on a click).
`findRedirectScripts` now needs real obfuscation (atob, char codes, a packer, a long run of %xx escapes) or a literal script address
on another unknown site, and skips email scramblers. Fixtures for all five shapes are in `scripts/site-compromise.test.ts`.
Cleared: M.P.S. Bathrooms, IPass Driving School (still high for another reason), Heronswood Driving Tuition, C.K Electrical Contractors,
MDB Plumbing & Tiling, J H Roofing Solutions, JLM Electricians, Darren Hunton Plumbing and Heating, Flower's Plumbing & Heating
(the last four cleared from their stored evidence, their sites would not load for a fresh look).

**Real hits, final: 2** (Crosskeys Carpentry & Locksmiths, Drive Hart: hidden casino links on another domain).

### UK site-risk counts (2026-12-06, after the Google pass and these clears)

Low 1,216 · Medium 238 · High 128 (1,582 checked; 12,452 UK leads have no stored check yet).
Of the 128 high: old WordPress 69 (64 + 5 that also lack a padlock) · no padlock / no HTTPS 38 (32 + 5 + 1) · certificate error 18 ·
site down 7 · **real hack signs 2**. Google Web Risk (Safe Browsing list) flags: 0 of 1,577.
