export const style = `
* {box-sizing:border-box}
body {margin:0;padding:clamp(8px,4vw,48px) 10px;min-height:100vh;display:grid;align-items:center;justify-items:center;
background:#24686d;font:14px Tahoma,Arial,sans-serif;color:#101822}
main {width:min(100%,1020px);min-width:0;box-shadow:6px 7px 0 #00313466}
main.login {max-width:438px}
.raised,button,.button,th {background:#d6d7d4;border:2px solid;border-color:#fff #343b42 #343b42 #fff;box-shadow:inset -1px -1px #888e90,inset 1px 1px #e7e7e4}
main.raised {padding:4px;box-shadow:6px 7px 0 #07373866}
header,h1,h2,.row,footer,.brand,.search,nav a {display:flex;align-items:center;gap:9px}
header,h1,h2 {margin:0;color:#fff;background:linear-gradient(90deg,#082855,#245b8e 72%,#39858e);font-size:14px;padding:7px 10px;font-weight:bold}
header span,h1 code,nav span,.toolbar form {margin-left:auto;font:13px 'Courier New',monospace}
header i,nav i {position:relative;background:#ffce50;border:1px solid #473923;box-shadow:inset 1px 1px #fff7b9;width:16px;height:12px;flex:none}
nav i:before {content:'';position:absolute;left:-1px;top:-4px;width:7px;height:3px;background:#edb537;border:1px solid #624620;border-bottom:0}
header i {background:repeating-linear-gradient(#fff 0 2px,#547baa 2px 4px);height:16px}
button,.button,input {font:inherit;color:inherit;padding:6px 15px}
button,.button {display:inline-block;text-align:center;text-decoration:none;cursor:pointer}
button:active,.button:active {border-color:#464a52 #fff #fff #464a52}
a {color:#123c74}
button:focus-visible,.button:focus-visible {outline:1px dotted;outline-offset:-5px}
input,nav,section,.sheet,.note {background:#fff;border:2px solid;border-color:#777c81 #fff #fff #777c81;box-shadow:inset 1px 1px #283543;min-width:0}
.brand {padding:20px;background:repeating-linear-gradient(135deg,#ffffff08 0 1px,transparent 1px 5px),linear-gradient(115deg,#09264c,#175674);color:#fff;gap:16px}
.brand b {display:block;font:bold italic clamp(28px,5vw,40px) Arial,sans-serif;letter-spacing:-2px;line-height:1.1;margin-bottom:3px}
.brand svg {width:84px;flex:none}
.login .brand {margin-top:3px}
.credentials {padding:18px;display:grid;gap:18px;font-size:13px;line-height:1.55}
fieldset {min-width:0;margin:0;padding:14px;border:2px groove #fff}
legend {padding:0 6px;font-weight:bold;color:#133665}
.credentials label {display:grid;grid-template-columns:96px 1fr;align-items:center;margin:6px 0}
input {padding:6px 8px;font:15px 'Courier New',monospace}
.credentials button {margin-left:auto;min-width:90px;font-weight:bold}
[role=alert],.low {color:#9b320c;font-weight:bold}
footer {margin-top:5px;gap:4px;font-size:12px}
footer span {padding:4px 7px;border:1px solid;border-color:#818383 #fff #fff #818383}
footer span:nth-of-type(2) {flex:1}
.toolbar {padding:8px}
.split {display:grid;grid-template-columns:211px 1fr;gap:6px}
nav {padding:2px;background:#fbfbf7}
h2 {background:#c5cfda;color:#122e51;margin-bottom:7px}
nav a {padding:10px 8px;text-decoration:none;color:#111b26}
nav a:hover,tr:hover td {background:#fff1bd}
nav a[aria-current] {background:#133c70;color:white}
section {background:#e5e5df;padding:3px;display:flex;flex-direction:column;min-height:452px}
h1 {background:#435e7a}
.report {padding:12px;display:grid;gap:14px}
.report .brand {padding:9px 18px}
.report .brand svg {width:66px}
.report .brand b {font-size:28px}
.overview {display:grid;grid-template-columns:1fr 1.15fr;gap:10px}
.bar,.level {display:grid;grid-template-columns:80px 1fr 22px;gap:6px;align-items:center;font-size:13px}
.bar {height:35px}
.bar div {height:17px;background:repeating-linear-gradient(90deg,#24727c 0 6px,#e5e5df 6px 8px);border:1px solid #205367}
.level {grid-template-columns:60px 1fr 26px;padding:4px 0;border-bottom:1px solid #c9c9c3}
.bar b,.level b {text-align:right;font-family:'Courier New',monospace}
.note {line-height:1.5;padding:10px;background:#fffbd9;font-size:13px}
.search,.pager {padding:10px;flex-wrap:wrap;font-size:13px}
.search input {width:min(200px,38vw);margin-left:4px}
.sheet {overflow:auto;flex:1;margin:0 5px;background:#fff;padding:1px}
.sheet p {padding:10px}
table {width:100%;border-spacing:0;text-align:left;white-space:nowrap;font-size:13px}
th {padding:6px 8px}
td {padding:10px 8px;border-bottom:1px solid #ced7de;border-right:1px solid #ced7de}
tr:nth-child(even) {background:#edf4f8}
td:first-child,.numeric {font-family:'Courier New',monospace;font-weight:bold}
.numeric {text-align:right}
.pager span {margin-right:auto}
@media(max-width:820px){
.split {grid-template-columns:100%}
nav {display:flex;flex-wrap:wrap}
nav a {padding:9px;font-size:13px}
nav span,h2 {display:none}
}
@media(max-width:570px){
body {font-size:13px;padding:8px 5px}
.overview {grid-template-columns:100%}
.brand,.credentials,.report {padding:10px}
.brand svg {width:56px}
header,footer {font-size:11px}
footer span {padding:4px}
section {min-height:0}
.sheet {flex:auto}
nav a {width:50%}
}
`
