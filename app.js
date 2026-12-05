"use strict";
(() => {
const $=s=>document.querySelector(s);
const app=$("#app"), account=$("#account"), notice=$("#notice");
const esc=v=>String(v??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const timeFmt=v=>v?new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",dateStyle:"short",timeStyle:"medium",hour12:false}).format(new Date(v)):"—";
const scoreFmt=v=>v==null?"—":Number(v).toFixed(2).replace(".",",");
const letter=i=>"ABCD"[i];
const config=window.TLU_CONFIG||{};
let db, profile=null, attempt=null, pos=0, answers={}, marks=new Set(), pending=new Map(), inFlight=null, closed=false, submitting=false, lastHeartbeat=0, lastSaveError="", dashboard=null, adminRefreshing=false, adminSearch="", otpEmail="", otpSentAt=0, epoch=0, revision=0, heartbeatBusy=false, submitBusy=false, retryAt=0;
let clockMs=0, clockPerf=0;
function msg(t,type=""){notice.textContent=t;notice.className="notice "+type;notice.hidden=!t;}
function setPage(html){app.innerHTML=html;app.setAttribute("aria-busy","false");}
function errorText(e){return e?.message||"Có lỗi kết nối. Vui lòng thử lại.";}
async function rpc(name,args={}){const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message);return data;}
function busy(button,on,label){if(!button)return;if(on){button.dataset.label=button.textContent;button.disabled=true;button.textContent=label||"Đang xử lý…";}else{button.disabled=false;button.textContent=button.dataset.label||button.textContent;}}
function setAccount(email){account.innerHTML=email?'<span title="'+esc(email)+'">'+esc(email)+'</span><button class="btn secondary" id="logout">Đăng xuất</button>':"";if(email)$("#logout").onclick=logout;}
function reset(){epoch++;profile=null;attempt=null;pos=0;answers={};marks=new Set();pending=new Map();inFlight=null;closed=false;submitting=false;dashboard=null;lastSaveError="";otpEmail="";lastHeartbeat=0;adminSearch="";revision=0;retryAt=0;heartbeatBusy=false;submitBusy=false;setAccount("");}
async function logout(){if(attempt?.status==="active"&&!closed&&!confirm("Đăng xuất không dừng đồng hồ. Bài thi vẫn tiếp tục tính thời gian. Đăng xuất?"))return;if(pending.size||inFlight){msg("Chờ lưu các câu trả lời trước khi đăng xuất.","error");return;}try{await db.auth.signOut({scope:"local"});}catch{}reset();msg("");login();}
function login(){
 setAccount("");const step=!!otpEmail;
 setPage('<section class="login-layout"><div class="login-hero"><div><div class="kicker">Học phần · Luật Xây dựng</div><h1>Kiểm tra kiến thức<br>Luật Xây dựng</h1><p>Luật Xây dựng 135/2025/QH15 và các văn bản hướng dẫn. Hãy đọc kỹ câu hỏi, chọn phương án phù hợp nhất.</p><div class="exam-facts"><div class="fact"><strong>40</strong><span>Câu hỏi</span></div><div class="fact"><strong>60</strong><span>Phút làm bài</span></div><div class="fact"><strong>10</strong><span>Điểm tối đa</span></div></div></div><div class="hero-bottom">Mỗi câu đúng 0,25 điểm · Một lượt thi / học viên</div></div><div class="login-panel"><div class="kicker">Xác thực học viên & quản trị</div><h2>'+ (step?"Nhập mã xác thực":"Đăng nhập bằng email")+'</h2><p class="muted small">'+(step?'Mã OTP được gửi tới <strong>'+esc(otpEmail)+'</strong>. Kiểm tra cả thư rác.':'Sử dụng đúng email đã được giảng viên cấp quyền. Không cần đặt mật khẩu.')+'</p><form id="login-form">'+
 (step?'<div class="field"><label for="otp">Mã OTP trong email</label><input id="otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" required placeholder="Nhập mã OTP"></div><button class="btn primary block" type="submit" id="auth-btn">Xác thực & đăng nhập</button><div class="row" style="margin-top:12px"><button class="btn ghost" type="button" id="change-email">Đổi email</button><button class="btn ghost" type="button" id="resend">Gửi lại mã</button></div>':'<div class="field"><label for="email">Địa chỉ email</label><input id="email" type="email" autocomplete="email" required placeholder="Email đã đăng ký"></div><button class="btn primary block" type="submit" id="auth-btn">Gửi mã xác thực</button>')+'</form><div class="hint">Chỉ bắt đầu tính 60 phút khi bạn nhấn <b>Bắt đầu làm bài</b>. Đăng nhập không làm mất thời gian thi.</div></div></section>');
 $("#login-form").onsubmit=async e=>{e.preventDefault();const b=$("#auth-btn");busy(b,true);msg("");try{if(!step){const email=$("#email").value.trim().toLowerCase();await sendOtp(email);otpEmail=email;otpSentAt=Date.now();login();msg("Mã xác thực đã được gửi. Vui lòng kiểm tra hộp thư.","success");}else{const token=$("#otp").value.trim();const {error}=await db.auth.verifyOtp({email:otpEmail,token,type:"email"});if(error)throw error;otpEmail="";await loadProfile();}}catch(e){msg(errorText(e),"error");busy(b,false);}};
 if(step){$("#change-email").onclick=()=>{otpEmail="";msg("");login();};$("#resend").onclick=async()=>{if(Date.now()-otpSentAt<60000){msg("Vui lòng chờ ít nhất 60 giây trước khi gửi lại mã.","error");return;}const b=$("#resend");busy(b,true);try{await sendOtp(otpEmail);otpSentAt=Date.now();msg("Đã yêu cầu gửi lại mã.","success");}catch(e){msg(errorText(e),"error");}finally{busy(b,false);}};}
}
async function sendOtp(email){const {error}=await db.auth.signInWithOtp({email,options:{shouldCreateUser:true}});if(error)throw error;}
async function loadProfile(){msg("");const p=await rpc("tlu_me");profile=p;setAccount(p.email);if(p.role==="admin")await openAdmin();else if(p.role==="student"){if(p.attempt)useAttempt(p.attempt);else welcome();}else setPage('<section class="card disabled-screen"><div class="kicker">Truy cập bị từ chối</div><h1>Email chưa được cấp quyền dự thi</h1><p>Vui lòng liên hệ giảng viên để kiểm tra danh sách. Không có dữ liệu đề thi được cung cấp cho tài khoản này.</p><button class="btn secondary" id="reload" style="margin-top:19px">Kiểm tra lại</button></section>'),$("#reload").onclick=()=>loadProfile().catch(e=>msg(errorText(e),"error"));}
function welcome(){
 setPage('<section class="card welcome"><div class="welcome-header"><div><div class="kicker">Thông tin dự thi</div><h1>Xin chào, '+esc(profile.name)+'</h1><p class="muted">'+esc(profile.email)+(profile.code?' · Mã học viên: '+esc(profile.code):'')+'</p></div><span class="pill '+(profile.is_open?'green':'gray')+'">'+(profile.is_open?'ĐANG MỞ':'CHƯA MỞ / ĐÃ ĐÓNG')+'</span></div><div class="metrics"><div class="metric"><strong>40</strong><span>Câu trắc nghiệm</span></div><div class="metric"><strong>60</strong><span>Phút làm bài</span></div><div class="metric"><strong>10,00</strong><span>Điểm tối đa</span></div></div><h3>Quy định khi làm bài</h3><ol class="rules"><li>Mỗi câu có 4 phương án, chỉ chọn 1. Mỗi câu đúng 0,25 điểm; sai hoặc bỏ trống 0 điểm.</li><li>Đồng hồ bắt đầu tính khi nhấn nút bắt đầu. Tải lại trang hoặc đăng xuất không đặt lại thời gian.</li><li>Câu trả lời được lưu lên máy chủ ngay khi chọn. Hãy kiểm tra thông báo lưu và giữ kết nối mạng.</li><li>Hệ thống tự động kết thúc khi hết giờ; mỗi email chỉ làm một lần. Điểm được hiển thị sau khi nộp.</li></ol><div class="buttons"><button class="btn primary" id="start" '+(profile.is_open?'':'disabled')+'>Bắt đầu làm bài</button><button class="btn secondary" id="reload">Cập nhật trạng thái</button></div></section>');
 $("#reload").onclick=()=>loadProfile().catch(e=>msg(errorText(e),"error"));
 $("#start").onclick=async()=>{if(!confirm("Bắt đầu ngay: bạn có 60 phút và chỉ một lượt thi. Tiếp tục?"))return;const b=$("#start");busy(b,true);try{useAttempt(await rpc("tlu_start"));}catch(e){msg(errorText(e),"error");busy(b,false);}};
}
function syncClock(a){if(a.deadline&&a.server_now){clockMs=Math.max(0,Date.parse(a.deadline)-Date.parse(a.server_now));clockPerf=performance.now();}}
function remaining(){return Math.max(0,clockMs-(performance.now()-clockPerf));}
function useAttempt(a){attempt=a;syncClock(a);pending.clear();lastSaveError="";if(a.status==="submitted"){closed=true;showResult(a);return;}answers={...a.answers};closed=false;pos=0;lastHeartbeat=performance.now();showExam();}
function applyServer(a){if(attempt?.status==="submitted"&&a.status!=="submitted")return false;syncClock(a);if(a.status==="submitted"){attempt={...attempt,...a};pending.clear();closed=true;submitting=false;showResult(attempt);return false;}attempt={...attempt,...a};return true;}
function showExam(){
 setPage('<section class="exam-header"><div><div class="kicker" style="margin-bottom:3px">Bài thi Luật Xây dựng</div><h2 id="progress-label"></h2><div class="track"><div id="progress-fill"></div></div></div><div><div class="time-label">Thời gian còn lại</div><div class="timer" id="timer" aria-label="Thời gian còn lại">60:00</div></div></section><div class="exam-grid"><section class="card question-card" id="question"></section><aside class="card exam-nav"><div class="row"><h3>Câu hỏi</h3><span class="pill" id="answered-badge">0/40</span></div><div class="qgrid" id="qgrid"></div><div class="legend"><i class="dot done"></i> Đã chọn <i class="dot"></i> Chưa chọn <i class="dot flag"></i> Đánh dấu</div><div class="save-state" id="save-state" role="status"></div><button class="btn danger block" id="submit">Nộp bài</button></aside></div>');
 $("#submit").onclick=manualSubmit;
 renderQuestion();renderProgress();tick();
}
function renderQuestion(){
 if(!attempt||attempt.status!=="active"||!$("#question"))return;
 const q=attempt.questions[pos];const selected=answers[q.id];
 $("#question").innerHTML='<div class="question-top row"><span class="pill">CÂU '+(pos+1)+' / 40</span><button class="btn secondary" id="mark" '+(closed?'disabled':'')+'>'+ (marks.has(q.id)?'✓ Đã đánh dấu':'☆ Đánh dấu xem lại')+'</button></div><div class="question-text">'+esc(q.prompt)+'</div><div class="options" role="group" aria-label="Chọn một đáp án">'+q.options.map((o,i)=>'<button type="button" class="option '+(selected===i?'selected':'')+'" data-choice="'+i+'" aria-pressed="'+(selected===i)+'" '+(closed?'disabled':'')+'><span class="letter">'+letter(i)+'</span><span class="optext">'+esc(o)+'</span></button>').join("")+'</div><div class="row nav-controls"><button class="btn ghost" id="clear" '+(selected==null||closed?'disabled':'')+'>Bỏ lựa chọn</button><div class="buttons"><button class="btn secondary" id="prev" '+(!pos?'disabled':'')+'>← Câu trước</button><button class="btn primary" id="next" '+(pos===39?'disabled':'')+'>Câu sau →</button></div></div>';
 $("#question").querySelectorAll("[data-choice]").forEach(btn=>btn.onclick=()=>choose(q.id,Number(btn.dataset.choice)));
 $("#clear").onclick=()=>choose(q.id,null);
 $("#mark").onclick=()=>{if(closed)return;marks.has(q.id)?marks.delete(q.id):marks.add(q.id);renderQuestion();renderProgress();};
 $("#prev").onclick=()=>navigate(pos-1);$("#next").onclick=()=>navigate(pos+1);
}
function navigate(n){if(n>=0&&n<40){pos=n;renderQuestion();renderProgress();if(innerWidth<821)$("#question").scrollIntoView({block:"start",behavior:"smooth"});}}
function renderProgress(){
 if(!$("#qgrid")||!attempt?.questions)return;
 const count=Object.keys(answers).length;
 $("#progress-label").textContent="Đã trả lời "+count+" / 40 câu";
 $("#progress-fill").style.width=(count/40*100)+"%";$("#answered-badge").textContent=count+"/40";
 $("#qgrid").innerHTML=attempt.questions.map((q,i)=>'<button class="qnav '+(answers[q.id]!=null?'done ':'')+(marks.has(q.id)?'marked ':'')+(i===pos?'current':'')+'" data-pos="'+i+'" aria-label="Câu '+(i+1)+(answers[q.id]!=null?' đã trả lời':' chưa trả lời')+'">'+(i+1)+'</button>').join("");
 $("#qgrid").querySelectorAll("[data-pos]").forEach(b=>b.onclick=()=>navigate(Number(b.dataset.pos)));
 renderSave();
}
function renderSave(){const el=$("#save-state");if(!el)return;let still=pending.size+(inFlight?1:0);el.classList.toggle("pending",!!still||!!lastSaveError||closed);el.textContent=closed?"Đã khóa bài. Đang xác nhận kết quả…":lastSaveError?"Chưa đồng bộ đủ. Đang thử lưu lại…":still?"Đang lưu lên máy chủ…":"✓ Đã lưu lên máy chủ";if($("#submit"))$("#submit").disabled=closed||submitting;}
function choose(qid,val){if(closed||submitting||remaining()<=0)return;revision++;if(val===null)delete answers[qid];else answers[qid]=val;pending.set(qid,val);renderQuestion();renderProgress();flushPending();}
async function flushPending(){
 if(inFlight)return inFlight;
 if(!attempt||attempt.status!=="active"||closed||!pending.size)return;
 const runEpoch=epoch;
 const run=async()=>{
  while(pending.size&&attempt?.status==="active"&&!closed&&remaining()>0&&epoch===runEpoch){
    const [qid,val]=pending.entries().next().value;pending.delete(qid);
    try{
      const a=await rpc("tlu_save",{p_id:attempt.id,p_question:qid,p_choice:val});
      if(epoch!==runEpoch)return;
      lastSaveError="";if(!applyServer(a))break;
    }catch(e){
      if(epoch!==runEpoch)return;
      if(!pending.has(qid))pending.set(qid,val);
      lastSaveError=errorText(e);retryAt=performance.now()+2000;break;
    }
  }
 };
 inFlight=run();renderSave();try{await inFlight;}finally{if(epoch===runEpoch){inFlight=null;renderSave();}}
}
async function manualSubmit(){
 if(submitting||closed||attempt?.status!=="active")return;
 let missing=40-Object.keys(answers).length;
 if(!confirm("Nộp bài ngay? "+(missing?"Còn "+missing+" câu chưa trả lời. ":"Bạn đã chọn đủ 40 câu. ")+"Sau khi nộp không thể sửa."))return;
 submitting=true;renderSave();await flushPending();
 if(attempt?.status==="submitted"){submitting=false;return;}
 if(pending.size&&remaining()>0&&!confirm("Một số lựa chọn chưa được máy chủ xác nhận. Nộp với các câu đã lưu, hay hủy để thử kết nối lại?")){submitting=false;renderSave();return;}
 await submitNow();
}
async function submitNow(){
 if(attempt?.status!=="active"||submitBusy)return;
 submitBusy=true;closed=true;submitting=true;renderQuestion();renderSave();
 try{const a=await rpc("tlu_submit",{p_id:attempt.id});applyServer(a);msg("");}
 catch(e){submitting=false;if(remaining()>0){closed=false;renderQuestion();msg("Chưa xác nhận nộp bài: "+errorText(e)+". Vui lòng thử lại.","error");}else msg("Đã hết giờ; bài bị khóa. Đang chờ kết nối để xác nhận kết quả. Máy chủ sẽ tự chấm bài đã lưu.","error");renderSave();}finally{submitBusy=false;}
}
function showResult(a){
 const n=a.correct_count??0;
 setPage('<section class="card result"><div class="result-icon">✓</div><div class="kicker">Kết quả chính thức từ máy chủ</div><h1>Đã nộp bài thành công</h1><p class="muted">'+esc(profile?.name||profile?.email)+'</p><div class="score">'+scoreFmt(a.score)+'</div><div class="score-label">Điểm trên thang 10</div><div class="metrics"><div class="metric"><strong>'+n+'/40</strong><span>Số câu đúng</span></div><div class="metric"><strong>'+a.answered+'/40</strong><span>Số câu đã trả lời</span></div></div><p><b>Thời gian nộp:</b> '+esc(timeFmt(a.submitted_at))+'</p><p><span class="pill green">'+(a.submit_reason==="timeout"?"TỰ ĐỘNG NỘP KHI HẾT GIỜ":"NỘP BÀI CHỦ ĐỘNG")+'</span></p><p class="muted small">Điểm đã được lưu vào bảng điểm của giảng viên. Mỗi email có một lượt thi.</p></section>');
}
async function heartbeat(){
 if(!attempt||attempt.status!=="active"||submitting||closed||inFlight||heartbeatBusy)return;
 lastHeartbeat=performance.now();heartbeatBusy=true;const seen=revision,e=epoch;
 try{const p=await rpc("tlu_me");if(e!==epoch||!p.attempt)return;const a=p.attempt;if(a.status==="submitted"){applyServer(a);return;}if(attempt.status==="active"&&seen===revision&&!pending.size&&!inFlight&&!submitting&&!closed){if(applyServer(a)){answers={...a.answers};renderQuestion();renderProgress();}}}catch(e){if(!navigator.onLine)msg("Mất kết nối. Hãy kết nối lại trước khi hết giờ để lưu các đáp án.","error");}finally{heartbeatBusy=false;}
}
function tick(){
 if(attempt?.status!=="active"||!$("#timer"))return;
 const rem=remaining(),s=Math.ceil(rem/1000),timer=$("#timer");timer.textContent=String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");timer.classList.toggle("urgent",s<=300);
 if(rem<=0){if(!closed){closed=true;renderQuestion();renderSave();}if(!submitting)submitNow();return;}
 if(pending.size&&!inFlight&&!closed&&!submitting&&performance.now()>=retryAt)flushPending();
 if(performance.now()-lastHeartbeat>30000)heartbeat();
}
async function openAdmin(){
 setPage('<section><div class="admin-head row"><div><div class="kicker">Quản trị kỳ thi</div><h1>Bảng điều khiển</h1><p class="muted small">Quản lý danh sách học viên, mở kỳ thi và theo dõi kết quả.</p></div><div class="buttons"><button id="refresh" class="btn secondary">Làm mới</button><button id="export" class="btn primary">↓ Xuất Excel (.xlsx)</button></div></div><div class="admin-grid" id="admin-metrics"></div><div class="admin-tools"><div class="card"><h2>Trạng thái kỳ thi</h2><p id="open-state" class="muted">Đang tải…</p><div class="buttons" style="margin-top:15px"><button class="btn primary" id="toggle-open">…</button></div><p class="small muted">Đóng kỳ thi chỉ ngăn lượt thi mới. Bài đang làm vẫn đủ 60 phút đến hạn riêng.</p></div><div class="card"><h2>Thêm / cập nhật học viên</h2><form id="roster-form"><div class="field"><label for="roster">Mỗi dòng: email; họ tên (không bắt buộc); mã học viên (không bắt buộc)</label><textarea id="roster" rows="4" required placeholder="hocvien@example.com; Nguyễn Văn A; HV001&#10;hocvien2@example.com; Trần Thị B; HV002"></textarea></div><button class="btn primary" id="add-roster" type="submit">Lưu danh sách</button><p class="muted small">Có thể dán 500 dòng mỗi lần từ Excel (tab) hoặc dấu chấm phẩy. Không tự mở lại người đã khóa.</p></form></div></div><section class="card"><div class="row"><h2>Danh sách và kết quả</h2><div class="search"><input type="search" id="search" placeholder="Tìm email, tên, mã học viên"></div></div><div class="table-wrap"><table><thead><tr><th>Họ tên / Mã</th><th>Email</th><th>Quyền</th><th>Trạng thái</th><th>Đã trả lời</th><th>Đúng</th><th>Điểm / 10</th><th>Nộp bài (VN)</th><th>Thao tác</th></tr></thead><tbody id="roster-body"></tbody></table></div><p class="small muted" id="admin-updated"></p></section></section>');
 $("#refresh").onclick=()=>refreshAdmin().catch(e=>msg(errorText(e),"error"));
 $("#export").onclick=async()=>{const b=$("#export");busy(b,true);try{const d=await rpc("tlu_admin_dashboard");dashboard=d;renderAdmin();const data=TLU_XLSX.gradebook(d.rows);const url=URL.createObjectURL(new Blob([data],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));const a=document.createElement("a");a.href=url;a.download="Bang_diem_Luat_Xay_dung_"+new Date().toISOString().slice(0,10)+".xlsx";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}catch(e){msg(errorText(e),"error");}finally{busy(b,false);}};
 $("#search").oninput=e=>{adminSearch=e.target.value.trim().toLowerCase();renderTable();};
 $("#toggle-open").onclick=async()=>{if(!dashboard)return;const next=!dashboard.is_open;if(!confirm(next?"Mở kỳ thi cho các email được cấp quyền?":"Đóng nhận lượt thi mới? Bài đang làm vẫn tiếp tục."))return;const b=$("#toggle-open");busy(b,true);try{await rpc("tlu_admin_open",{p_open:next});await refreshAdmin();msg(next?"Đã mở kỳ thi.":"Đã đóng nhận lượt thi mới.","success");}catch(e){msg(errorText(e),"error");}finally{b.disabled=false;renderAdmin();}};
 $("#roster-form").onsubmit=async e=>{e.preventDefault();const b=$("#add-roster");busy(b,true);try{const rows=parseRoster($("#roster").value);await rpc("tlu_admin_roster",{p_rows:rows});$("#roster").value="";await refreshAdmin();msg("Đã lưu "+rows.length+" học viên.","success");}catch(e){msg(errorText(e),"error");}finally{busy(b,false);}};
 await refreshAdmin();
}
function parseRoster(text){
 let lines=text.trim().split(/\r?\n/).filter(l=>l.trim()),data=[];
 if(lines.length>500)throw Error("Tối đa 500 dòng mỗi lần.");
 for(let i=0;i<lines.length;i++){const cells=lines[i].split(lines[i].includes("\t")?"\t":";").map(x=>x.trim());if(i===0&&cells[0].toLowerCase()==="email")continue;const [email,name="",code=""]=cells;if(cells.length>3||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email))throw Error("Dòng "+(i+1)+": cần email hợp lệ.");data.push({email:email.toLowerCase(),name,code});}
 if(!data.length)throw Error("Danh sách trống.");if(new Set(data.map(r=>r.email)).size!==data.length)throw Error("Danh sách có email trùng.");return data;
}
async function refreshAdmin(){if(adminRefreshing||profile?.role!=="admin")return;adminRefreshing=true;const e=epoch;try{const d=await rpc("tlu_admin_dashboard");if(e!==epoch)return;dashboard=d;renderAdmin();}finally{adminRefreshing=false;}}
function renderAdmin(){if(!dashboard||!$("#admin-metrics"))return;const rows=dashboard.rows;const vals=[[rows.length,"Trong danh sách"],[rows.filter(r=>r.status==="not_started").length,"Chưa thi"],[rows.filter(r=>r.status==="active").length,"Đang thi"],[rows.filter(r=>r.status==="submitted").length,"Đã nộp"]];$("#admin-metrics").innerHTML=vals.map(([v,l])=>'<div class="metric"><strong>'+v+'</strong><span>'+l+'</span></div>').join("");$("#open-state").innerHTML='<span class="pill '+(dashboard.is_open?"green":"gray")+'">'+(dashboard.is_open?"ĐANG MỞ":"ĐANG ĐÓNG")+'</span>';$("#toggle-open").textContent=dashboard.is_open?"Đóng nhận lượt thi":"Mở kỳ thi";$("#admin-updated").textContent="Cập nhật: "+timeFmt(dashboard.server_now)+" (giờ Việt Nam).";renderTable();}
function renderTable(){if(!dashboard||!$("#roster-body"))return;const rows=dashboard.rows.filter(r=>[r.email,r.name,r.code].join(" ").toLowerCase().includes(adminSearch));$("#roster-body").innerHTML=rows.length?rows.map(r=>'<tr><td><strong>'+esc(r.name)+'</strong><br><span class="muted small">'+esc(r.code||"—")+'</span></td><td>'+esc(r.email)+'</td><td><span class="pill '+(r.active?"green":"red")+'">'+(r.active?"Cho phép":"Khóa")+'</span></td><td><span class="pill '+(r.status==="submitted"?"green":r.status==="active"?"orange":"gray")+'">'+({submitted:"Đã nộp",active:"Đang thi",not_started:"Chưa thi"}[r.status])+'</span></td><td class="num">'+(r.answered??"—")+'</td><td class="num">'+(r.correct_count??"—")+'</td><td class="num"><strong>'+scoreFmt(r.score)+'</strong></td><td>'+esc(timeFmt(r.submitted_at))+'</td><td><button class="btn secondary small" data-access="'+esc(r.email)+'" data-active="'+(!r.active)+'" '+(r.status==="active"?"disabled":"")+'>'+(r.active?"Khóa":"Mở quyền")+'</button></td></tr>').join(""):'<tr><td colspan="9" class="empty">Chưa có học viên phù hợp.</td></tr>';
 $("#roster-body").querySelectorAll("[data-access]").forEach(b=>b.onclick=async()=>{if(!confirm((b.dataset.active==="true"?"Mở quyền cho ":"Khóa quyền của ")+b.dataset.access+"?"))return;busy(b,true);try{await rpc("tlu_admin_access",{p_email:b.dataset.access,p_active:b.dataset.active==="true"});await refreshAdmin();}catch(e){msg(errorText(e),"error");busy(b,false);}});
}
async function init(){
 if(!config.supabaseUrl||config.supabaseUrl.includes("YOUR_")||!config.supabaseKey||config.supabaseKey.includes("YOUR_")){
 setPage('<section class="card disabled-screen"><div class="kicker">Cấu hình quản trị</div><h1>Hệ thống chưa được kết nối</h1><p>Giảng viên cần cấu hình Supabase trong file <b>config.js</b> và tạo cơ sở dữ liệu trước khi mở kỳ thi.</p><div class="hint">Không có chế độ thi thật khi chưa kết nối máy chủ. Xem hướng dẫn trong gói triển khai.</div></section>');return;
 }
 if(!window.supabase){setPage('<section class="card disabled-screen"><h1>Không tải được thư viện kết nối</h1><p>Kiểm tra mạng rồi tải lại trang.</p></section>');return;}
 try{db=window.supabase.createClient(config.supabaseUrl,config.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true}});const {data,error}=await db.auth.getSession();if(error)throw error;if(data.session)await loadProfile();else login();}
 catch(e){msg(errorText(e),"error");login();}
}
setInterval(tick,1000);
setInterval(()=>{if(profile?.role==="admin")refreshAdmin().catch(()=>{});},15000);
window.addEventListener("online",()=>{if(attempt?.status==="active"){msg("");if(closed)submitNow();else{flushPending();heartbeat();}}});
document.addEventListener("visibilitychange",()=>{if(!document.hidden){tick();if(profile?.role==="admin")refreshAdmin().catch(()=>{});else heartbeat();}});
window.addEventListener("beforeunload",e=>{if(pending.size||inFlight){e.preventDefault();e.returnValue="";}});
init();
})();
