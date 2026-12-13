require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const http = require('http');
const {
    WebSocketServer
}
= require('ws');
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({
    noServer: true
}
);
const PORT = Number(process.env.PORT || 3000);
const ROOT = path.resolve(__dirname, '..');
const DATA = path.resolve(ROOT, process.env.DATABASE_PATH || './data/kaelthor.sqlite');
const UPLOADS = path.resolve(ROOT, process.env.UPLOAD_DIR || './uploads');
fs.mkdirSync(path.dirname(DATA), {
    recursive:true
}
);
fs.mkdirSync(UPLOADS, {
    recursive:true
}
);
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('Set JWT_SECRET to a random value of at least 32 characters.');
const db = new Database(DATA);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL, xuid TEXT UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'player', level INTEGER DEFAULT 1, rank TEXT DEFAULT 'F', xp INTEGER DEFAULT 0, playtime INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_seen TEXT);
CREATE TABLE IF NOT EXISTS admins(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, granted_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS mods(id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, version TEXT NOT NULL, category TEXT DEFAULT 'Addon', creator_id INTEGER REFERENCES users(id), file_name TEXT NOT NULL, file_path TEXT NOT NULL, downloads INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS mod_updates(id INTEGER PRIMARY KEY, mod_id INTEGER REFERENCES mods(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id), version TEXT NOT NULL, changelog TEXT NOT NULL, file_name TEXT NOT NULL, file_path TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS forum_posts(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), title TEXT NOT NULL, body TEXT NOT NULL, category TEXT DEFAULT 'General', media_json TEXT DEFAULT '[]', pinned INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS forum_replies(id INTEGER PRIMARY KEY, post_id INTEGER REFERENCES forum_posts(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id), body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, room TEXT NOT NULL, user_id INTEGER REFERENCES users(id), recipient_id INTEGER REFERENCES users(id), guild TEXT, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, admin_id INTEGER REFERENCES users(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS wallets(user_id INTEGER PRIMARY KEY REFERENCES users(id), balance INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', price INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT -1, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS cart_items(user_id INTEGER REFERENCES users(id), product_id INTEGER REFERENCES products(id), quantity INTEGER NOT NULL, PRIMARY KEY(user_id, product_id));
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), total INTEGER NOT NULL, status TEXT DEFAULT 'paid', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS deliveries(id INTEGER PRIMARY KEY, order_id INTEGER REFERENCES orders(id), user_id INTEGER REFERENCES users(id), item_name TEXT NOT NULL, quantity INTEGER NOT NULL, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items(order_id INTEGER REFERENCES orders(id), product_id INTEGER, name TEXT, quantity INTEGER, price INTEGER);
CREATE TABLE IF NOT EXISTS mail(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), sender TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, read_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS trades(id INTEGER PRIMARY KEY, from_user INTEGER REFERENCES users(id), to_user INTEGER REFERENCES users(id), offer TEXT NOT NULL, request TEXT NOT NULL, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY, admin_id INTEGER, action TEXT NOT NULL, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS friend_requests(id INTEGER PRIMARY KEY, from_user INTEGER REFERENCES users(id) ON DELETE CASCADE, to_user INTEGER REFERENCES users(id) ON DELETE CASCADE, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(from_user,to_user));
CREATE TABLE IF NOT EXISTS guild_members(guild TEXT NOT NULL, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, role TEXT DEFAULT 'member', PRIMARY KEY(guild,user_id));
CREATE TABLE IF NOT EXISTS official_releases(id INTEGER PRIMARY KEY, version TEXT NOT NULL UNIQUE, title TEXT NOT NULL, notes TEXT NOT NULL, changelog TEXT NOT NULL, file_name TEXT NOT NULL, file_path TEXT NOT NULL, published_by INTEGER REFERENCES users(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);
const q = (sql) => db.prepare(sql);
try {
    db.exec("ALTER TABLE forum_posts ADD COLUMN media_json TEXT DEFAULT '[]'");
}
catch {
}
const publicUser = u => ({
    id:u.id, username:u.username, xuid:u.xuid, role:u.role, createdAt:u.created_at
}
);
const tokenFor = u => jwt.sign({
    sub:u.id, role:u.role
}
, process.env.JWT_SECRET, {
    expiresIn:'7d'
}
);
function auth(req,res,next){
    try{
        const h=req.headers.authorization||'';
        const t=h.startsWith('Bearer ')?h.slice(7):'';
        const p=jwt.verify(t,process.env.JWT_SECRET);
        req.user=q('SELECT * FROM users WHERE id=?').get(p.sub);
        if(!req.user)return res.status(401).json({
            error:'Account not found'
        }
        );
        next();
    }
    catch{
        return res.status(401).json({
            error:'Please sign in'
        }
        );
    }
}
function admin(req,res,next){
    if(req.user?.role!=='admin')return res.status(403).json({
        error:'Administrator access required'
    }
    );
    next();
}
function ownerOnly(req,res,next){
    if(String(req.user?.xuid||'')!=='2535473808293260')return res.status(403).json({error:'Only SoulLibrarian71 (XUID 2535473808293260), the Velthora SMP owner, can publish the official main addon.'});
    next();
}
function bridge(req,res,next){
    if(!process.env.BEDROCK_BRIDGE_TOKEN||req.headers['x-bedrock-token']!==process.env.BEDROCK_BRIDGE_TOKEN)return res.status(403).json({
        error:'Invalid server bridge credentials'
    }
    );
    next();
}
function audit(user,action,detail=''){
    q('INSERT INTO audit_log(admin_id,action,detail) VALUES(?,?,?)').run(user.id,action,String(detail).slice(0,1000));
}
function sendRoom(room,payload){
    const data=JSON.stringify(payload);
    for(const c of wss.clients)if(c.readyState===1&&c.rooms?.has(room))c.send(data);
}
app.use(helmet({
    crossOriginResourcePolicy:{
        policy:'cross-origin'
    }
}
));
app.use(cors({
    origin:(origin,cb)=>{
        const allowed=(process.env.CORS_ORIGIN||'').split(',').map(s=>s.trim()).filter(Boolean);if(!origin||allowed.includes(origin))return cb(null,true);cb(new Error('Origin not allowed'));
    }
    ,credentials:false
}
));
app.use(express.json({
    limit:'1mb'
}
));
const writeLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
app.use('/api/auth',rateLimit({
    windowMs:15*60*1000,limit:25,standardHeaders:true,legacyHeaders:false
}
));
app.get('/api/health',(req,res)=>res.json({
    ok:true,service:'Velthora SMP Community API',time:new Date().toISOString()
}
));
// A server-side bridge sets the player's username/XUID and hashes the password sent by /password.
app.post('/api/game/player-sync',bridge,(req,res)=>{
    const {
        username,xuid,balance,level,rank,xp,playtime,guilds=[]
    }
    =req.body||{
    }
    ;if(!username||!/^[0-9]{5,25}$/.test(String(xuid||'')))return res.status(400).json({
        error:'Username and XUID required'
    }
    );let u=q('SELECT id FROM users WHERE xuid=?').get(String(xuid));if(!u)return res.status(404).json({
        error:'Player has not linked a portal password yet'
    }
    );q('UPDATE users SET username=?,level=?,rank=?,xp=?,playtime=?,last_seen=CURRENT_TIMESTAMP WHERE id=?').run(String(username).slice(0,32),Math.max(1,Number(level)||1),String(rank||'F').slice(0,8),Math.max(0,Number(xp)||0),Math.max(0,Number(playtime)||0),u.id);if(Number.isFinite(Number(balance)))q('INSERT INTO wallets(user_id,balance) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET balance=excluded.balance').run(u.id,Math.max(0,Math.floor(Number(balance))));if(Array.isArray(guilds)){
        q('DELETE FROM guild_members WHERE user_id=?').run(u.id);for(const guild of guilds.slice(0,30)){
            const slug=String(guild).toLowerCase().replace(/[^a-z0-9_-]/g,'').slice(0,40);if(slug)q('INSERT OR IGNORE INTO guild_members(guild,user_id) VALUES(?,?)').run(slug,u.id);
        }
    }
    res.json({
        ok:true
    }
    );
}
);
app.get('/api/game/pending-deliveries',bridge,(req,res)=>{
    const xuid=String(req.query.xuid||'');const u=q('SELECT id FROM users WHERE xuid=?').get(xuid);if(!u)return res.status(404).json({
        error:'Player not found'
    }
    );res.json(q("SELECT id,order_id,item_name,quantity FROM deliveries WHERE user_id=? AND status='pending' ORDER BY id").all(u.id));
}
);
app.post('/api/game/deliveries/:id/ack',bridge,(req,res)=>{
    const {
        xuid
    }
    =req.body||{
    }
    ;const u=q('SELECT id FROM users WHERE xuid=?').get(String(xuid||''));if(!u)return res.status(404).json({
        error:'Player not found'
    }
    );const r=q("UPDATE deliveries SET status='delivered' WHERE id=? AND user_id=? AND status='pending'").run(req.params.id,u.id);res.json({
        ok:r.changes===1
    }
    );
}
);
app.post('/api/game/set-password',bridge,async(req,res)=>{
    const {
        username,xuid,password
    }
    =req.body||{
    }
    ;if(!username||!/^[0-9]{5,25}$/.test(String(xuid||''))||typeof password!=='string'||password.length<10||password.length>128)return res.status(400).json({
        error:'Invalid username, XUID or password (10-128 characters required)'
    }
    );const hash=await bcrypt.hash(password,12);let u=q('SELECT * FROM users WHERE xuid=?').get(String(xuid));if(u){
        q('UPDATE users SET username=?,password_hash=?,last_seen=CURRENT_TIMESTAMP WHERE id=?').run(String(username).slice(0,32),hash,u.id);
    }
    else{
        try{
            const r=q('INSERT INTO users(username,xuid,password_hash) VALUES(?,?,?)').run(String(username).slice(0,32),String(xuid),hash);q('INSERT INTO wallets(user_id,balance) VALUES(?,0)').run(r.lastInsertRowid);
        }
        catch(e){
            return res.status(409).json({
                error:'That username is already linked to another XUID'
            }
            );
        }
    }
    if(String(xuid)=== '2535473808293260') {
        q("UPDATE users SET username='SoulLibrarian71',role='admin' WHERE xuid=?").run(String(xuid));
        const owner=q('SELECT id FROM users WHERE xuid=?').get(String(xuid));
        if(owner) q('INSERT OR IGNORE INTO admins(user_id) VALUES(?)').run(owner.id);
    }
    res.json({
        ok:true,message:'Web sign-in credentials updated for this Bedrock identity.'
    }
    );
}
);
app.post('/api/auth/login',async(req,res)=>{
    const {
        username,password
    }
    =req.body||{
    }
    ;if(!username||!password)return res.status(400).json({
        error:'Username and password required'
    }
    );const u=q('SELECT * FROM users WHERE username=?').get(String(username));if(!u||!(await bcrypt.compare(String(password),u.password_hash)))return res.status(401).json({
        error:'Incorrect username or password'
    }
    );q('UPDATE users SET last_seen=CURRENT_TIMESTAMP WHERE id=?').run(u.id);res.json({
        token:tokenFor(u),user:publicUser(u)
    }
    );
}
);
app.get('/api/me',auth,(req,res)=>res.json({
    user:publicUser(req.user)
}
));
app.get('/api/users/lookup/:username',auth,(req,res)=>{
    const u=q('SELECT id,username FROM users WHERE username=?').get(req.params.username);if(!u)return res.status(404).json({
        error:'Player account not found'
    }
    );res.json(u);
}
);
app.post('/api/friends/request',auth,writeLimiter,(req,res)=>{
    const target=q('SELECT id FROM users WHERE username=? COLLATE NOCASE').get(String(req.body?.username||''));if(!target||target.id===req.user.id)return res.status(404).json({
        error:'Choose a different registered player.'
    }
    );if(q("SELECT 1 FROM friend_requests WHERE status='accepted' AND ((from_user=? AND to_user=?) OR (from_user=? AND to_user=?))").get(req.user.id,target.id,target.id,req.user.id))return res.status(409).json({
        error:'You are already friends.'
    }
    );try{
        const r=q('INSERT INTO friend_requests(from_user,to_user) VALUES(?,?)').run(req.user.id,target.id);res.status(201).json({
            id:r.lastInsertRowid
        }
        );
    }
    catch{
        return res.status(409).json({
            error:'A request already exists.'
        }
        );
    }
}
);
app.get('/api/friends',auth,(req,res)=>{
    const incoming=q("SELECT f.id,u.username FROM friend_requests f JOIN users u ON u.id=f.from_user WHERE f.to_user=? AND f.status='pending'").all(req.user.id);const friends=q("SELECT u.id,u.username FROM friend_requests f JOIN users u ON u.id=CASE WHEN f.from_user=? THEN f.to_user ELSE f.from_user END WHERE (f.from_user=? OR f.to_user=?) AND f.status='accepted'").all(req.user.id,req.user.id,req.user.id);res.json({
        incoming,friends
    }
    );
}
);
app.post('/api/friends/:id/accept',auth,(req,res)=>{
    const r=q("UPDATE friend_requests SET status='accepted' WHERE id=? AND to_user=? AND status='pending'").run(req.params.id,req.user.id);if(!r.changes)return res.status(404).json({
        error:'Request not found.'
    }
    );res.json({
        ok:true
    }
    );
}
);
app.post('/api/friends/:id/decline',auth,(req,res)=>{
    const r=q("DELETE FROM friend_requests WHERE id=? AND to_user=? AND status='pending'").run(req.params.id,req.user.id);res.json({
        ok:r.changes===1
    }
    );
}
);
app.get('/api/guilds/:slug/membership',auth,(req,res)=>{
    const slug=String(req.params.slug).toLowerCase().replace(/[^a-z0-9_-]/g,'').slice(0,40);res.json({
        member:!!q('SELECT 1 FROM guild_members WHERE guild=? AND user_id=?').get(slug,req.user.id)
    }
    );
}
);
app.get('/api/messages/:peerId',auth,(req,res)=>{
    const peer=Number(req.params.peerId);if(!q('SELECT id FROM users WHERE id=?').get(peer))return res.status(404).json({
        error:'Player not found'
    }
    );if(!q("SELECT 1 FROM friend_requests WHERE status='accepted' AND ((from_user=? AND to_user=?) OR (from_user=? AND to_user=?))").get(req.user.id,peer,peer,req.user.id))return res.status(403).json({
        error:'You can only message accepted friends.'
    }
    );const room=`dm:${Math.min(peer,req.user.id)}:${Math.max(peer,req.user.id)}`;res.json(q('SELECT m.*,u.username FROM messages m JOIN users u ON u.id=m.user_id WHERE m.room=? ORDER BY m.id DESC LIMIT 100').all(room).reverse());
}
);
app.post('/api/auth/change-password',auth,async(req,res)=>{
    const {
        currentPassword,newPassword
    }
    =req.body||{
    }
    ;if(!await bcrypt.compare(String(currentPassword||''),req.user.password_hash))return res.status(401).json({
        error:'Current password is incorrect'
    }
    );if(typeof newPassword!=='string'||newPassword.length<10||newPassword.length>128)return res.status(400).json({
        error:'New password must be 10-128 characters'
    }
    );q('UPDATE users SET password_hash=? WHERE id=?').run(await bcrypt.hash(newPassword,12),req.user.id);res.json({
        ok:true
    }
    );
}
);
const upload=multer({
    storage:multer.diskStorage({
        destination:UPLOADS,filename:(req,file,cb)=>cb(null,`${Date.now()}-${require('crypto').randomBytes(8).toString('hex')}.mcaddon`)
    }
    ),limits:{
        fileSize:100*1024*1024
    }
    ,fileFilter:(req,file,cb)=>cb(null,/\.mcaddon$/i.test(file.originalname))
}
);
const officialUpload = multer({
    storage:multer.diskStorage({
        destination:UPLOADS,filename:(req,file,cb)=>cb(null,`official-${Date.now()}-${require('crypto').randomBytes(8).toString('hex')}.mcaddon`)
    }),
    limits:{fileSize:150*1024*1024,files:1},
    fileFilter:(req,file,cb)=>cb(null,/\.mcaddon$/i.test(file.originalname))
});
const mediaUpload = multer({
    storage:multer.diskStorage({
        destination:UPLOADS,filename:(req,file,cb)=>{
            const ext=path.extname(file.originalname).toLowerCase().slice(0,8);cb(null,`${Date.now()}-${require('crypto').randomBytes(8).toString('hex')}${ext}`);
        }
    }
    ),limits:{
        fileSize:25*1024*1024,files:6
    }
    ,fileFilter:(req,file,cb)=>{
        const ok=/^image\/(png|jpeg|gif|webp|avif)$/.test(file.mimetype)||/^video\/(mp4|webm|ogg)$/.test(file.mimetype);cb(ok?null:new Error('Only supported image and video files are allowed.'),ok);
    }
}
);
app.get('/api/me/mods',auth,(req,res)=>res.json(q('SELECT id,title,description,version,category,downloads,created_at FROM mods WHERE creator_id=? ORDER BY created_at DESC').all(req.user.id)));
app.get('/api/search',auth,(req,res)=>{const term=`%${String(req.query.q||'').slice(0,80)}%`;res.json({mods:q('SELECT id,title,description,version FROM mods WHERE title LIKE ? OR description LIKE ? LIMIT 30').all(term,term),players:q('SELECT id,username,level,rank FROM users WHERE username LIKE ? LIMIT 30').all(term),posts:q('SELECT id,title,body,category FROM forum_posts WHERE title LIKE ? OR body LIKE ? ORDER BY created_at DESC LIMIT 30').all(term,term)});});
app.get('/api/mods',(req,res)=>{
    const s=`%${String(req.query.q||'').slice(0,80)}%`;res.json(q(`SELECT m.id,m.title,m.description,m.version,m.category,m.downloads,m.created_at,u.username creator FROM mods m LEFT JOIN users u ON u.id=m.creator_id WHERE m.title LIKE ? OR m.description LIKE ? ORDER BY m.created_at DESC LIMIT 100`).all(s,s));
}
);
app.get('/api/mods/:id',(req,res)=>{
    const m=q('SELECT m.*,u.username creator FROM mods m LEFT JOIN users u ON u.id=m.creator_id WHERE m.id=?').get(req.params.id);if(!m)return res.status(404).json({
        error:'Mod not found'
    }
    );res.json(m);
}
);
app.post('/api/mods',auth,writeLimiter,upload.single('file'),(req,res)=>{
    if(!req.file)return res.status(400).json({
        error:'Choose a .mcaddon file'
    }
    );const {
        title,description,version,category
    }
    =req.body;if(!title||!description||!version){
        fs.unlinkSync(req.file.path);return res.status(400).json({
            error:'Title, description and version are required'
        }
        );
    }
    const r=q('INSERT INTO mods(title,description,version,category,creator_id,file_name,file_path) VALUES(?,?,?,?,?,?,?)').run(String(title).slice(0,90),String(description).slice(0,4000),String(version).slice(0,30),String(category||'Addon').slice(0,40),req.user.id,req.file.originalname,req.file.filename);res.status(201).json({
        id:r.lastInsertRowid
    }
    );
}
);
app.get('/api/mods/:id/updates',(req,res)=>res.json(q('SELECT u.version,u.changelog,u.created_at,a.username updater FROM mod_updates u LEFT JOIN users a ON a.id=u.user_id WHERE u.mod_id=? ORDER BY u.created_at DESC').all(req.params.id)));
app.post('/api/mods/:id/update',auth,writeLimiter,upload.single('file'),(req,res)=>{
    const m=q('SELECT * FROM mods WHERE id=?').get(req.params.id);if(!m){
        if(req.file)fs.unlinkSync(req.file.path);return res.status(404).json({
            error:'Mod not found'
        }
        );
    }
    if(m.creator_id!==req.user.id&&req.user.role!=='admin'){
        if(req.file)fs.unlinkSync(req.file.path);return res.status(403).json({
            error:'Only the creator or an administrator can publish an update'
        }
        );
    }
    const {
        version,changelog
    }
    =req.body||{
    }
    ;if(!version||!changelog||!req.file){
        if(req.file)fs.unlinkSync(req.file.path);return res.status(400).json({
            error:'New version, changelog and .mcaddon file are required'
        }
        );
    }
    const tx=db.transaction(()=>{
        q('INSERT INTO mod_updates(mod_id,user_id,version,changelog,file_name,file_path) VALUES(?,?,?,?,?,?)').run(m.id,req.user.id,String(version).slice(0,30),String(changelog).slice(0,8000),req.file.originalname,req.file.filename);q('UPDATE mods SET version=?,file_name=?,file_path=? WHERE id=?').run(String(version).slice(0,30),req.file.originalname,req.file.filename,m.id);
    }
    );tx();res.json({
        ok:true
    }
    );
}
);
app.get('/api/mods/:id/file',(req,res)=>{
    const m=q('SELECT * FROM mods WHERE id=?').get(req.params.id);if(!m||!fs.existsSync(path.join(UPLOADS,m.file_path)))return res.status(404).json({
        error:'File unavailable'
    }
    );q('UPDATE mods SET downloads=downloads+1 WHERE id=?').run(m.id);res.download(path.join(UPLOADS,m.file_path),m.file_name);
}
);
app.get('/api/forums',(req,res)=>{
    const rows=q('SELECT p.*,u.username,(SELECT COUNT(*) FROM forum_replies r WHERE r.post_id=p.id) replies FROM forum_posts p LEFT JOIN users u ON u.id=p.user_id ORDER BY p.pinned DESC,p.created_at DESC LIMIT 100').all();res.json(rows.map(row=>({
        ...row,media:JSON.parse(row.media_json||'[]')
    }
    )));
}
);
app.post('/api/forums',auth,writeLimiter,mediaUpload.array('media',6),(req,res)=>{
    const {
        title,body,category
    }
    =req.body||{
    }
    ;if(!title||!body){
        for(const f of req.files||[])try{
            fs.unlinkSync(f.path);
        }
        catch{
        }
        return res.status(400).json({
            error:'Title and post body required'
        }
        );
    }
    const media=(req.files||[]).map(f=>({
        url:`/uploads/${f.filename}`,type:f.mimetype.startsWith('video/')?'video':'image',mime:f.mimetype,name:f.originalname
    }
    ));const r=q('INSERT INTO forum_posts(user_id,title,body,category,media_json) VALUES(?,?,?,?,?)').run(req.user.id,String(title).slice(0,140),String(body).slice(0,12000),String(category||'General').slice(0,40),JSON.stringify(media));res.status(201).json({
        id:r.lastInsertRowid,media
    }
    );
}
);
app.get('/api/forums/:id/replies',(req,res)=>res.json(q('SELECT r.*,u.username FROM forum_replies r LEFT JOIN users u ON u.id=r.user_id WHERE r.post_id=? ORDER BY r.created_at').all(req.params.id)));
app.post('/api/forums/:id/replies',auth,writeLimiter,(req,res)=>{
    if(!q('SELECT id FROM forum_posts WHERE id=?').get(req.params.id))return res.status(404).json({
        error:'Post not found'
    }
    );if(!req.body.body)return res.status(400).json({
        error:'Reply required'
    }
    );const r=q('INSERT INTO forum_replies(post_id,user_id,body) VALUES(?,?,?)').run(req.params.id,req.user.id,String(req.body.body).slice(0,5000));res.status(201).json({
        id:r.lastInsertRowid
    }
    );
}
);
app.get('/api/announcements',(req,res)=>res.json(q('SELECT a.*,u.username admin FROM announcements a LEFT JOIN users u ON u.id=a.admin_id ORDER BY a.created_at DESC LIMIT 50').all()));
app.post('/api/announcements',auth,admin,(req,res)=>{
    const {
        title,body
    }
    =req.body||{
    }
    ;if(!title||!body)return res.status(400).json({
        error:'Title and body required'
    }
    );const r=q('INSERT INTO announcements(title,body,admin_id) VALUES(?,?,?)').run(String(title).slice(0,120),String(body).slice(0,8000),req.user.id);audit(req.user,'announcement.create',r.lastInsertRowid);sendRoom('announcements',{
        type:'announcement',id:r.lastInsertRowid,title,body
    }
    );res.status(201).json({
        id:r.lastInsertRowid
    }
    );
}
);
app.get('/api/economy/me',auth,(req,res)=>{
    const w=q('SELECT balance FROM wallets WHERE user_id=?').get(req.user.id)||{
        balance:0
    }
    ;res.json(w);
}
);
app.get('/api/shop',(req,res)=>res.json(q('SELECT id,name,description,price,stock FROM products WHERE active=1 ORDER BY name').all()));
app.post('/api/cart/items',auth,(req,res)=>{
    const {
        productId,quantity
    }
    =req.body||{
    }
    ;const p=q('SELECT * FROM products WHERE id=? AND active=1').get(productId);if(!p)return res.status(404).json({
        error:'Product not found'
    }
    );const n=Math.max(1,Math.min(64,Number(quantity)||1));q('INSERT INTO cart_items(user_id,product_id,quantity) VALUES(?,?,?) ON CONFLICT(user_id,product_id) DO UPDATE SET quantity=excluded.quantity').run(req.user.id,p.id,n);res.json({
        ok:true
    }
    );
}
);
app.get('/api/cart',auth,(req,res)=>res.json(q('SELECT c.quantity,p.id productId,p.name,p.price,p.stock FROM cart_items c JOIN products p ON p.id=c.product_id WHERE c.user_id=?').all(req.user.id)));
app.delete('/api/cart/items/:id',auth,(req,res)=>{
    q('DELETE FROM cart_items WHERE user_id=? AND product_id=?').run(req.user.id,req.params.id);res.json({
        ok:true
    }
    );
}
);
app.post('/api/cart/checkout',auth,(req,res)=>{
    const items=q('SELECT c.quantity,p.* FROM cart_items c JOIN products p ON p.id=c.product_id WHERE c.user_id=? AND p.active=1').all(req.user.id);if(!items.length)return res.status(400).json({
        error:'Your cart is empty'
    }
    );const total=items.reduce((s,p)=>s+p.price*p.quantity,0);const w=q('SELECT balance FROM wallets WHERE user_id=?').get(req.user.id)||{
        balance:0
    }
    ;if(w.balance<total)return res.status(400).json({
        error:'Not enough coins'
    }
    );for(const p of items)if(p.stock>=0&&p.stock<p.quantity)return res.status(400).json({
        error:`Not enough stock: ${p.name}`
    }
    );const tx=db.transaction(()=>{
        q('UPDATE wallets SET balance=balance-? WHERE user_id=?').run(total,req.user.id);const o=q('INSERT INTO orders(user_id,total) VALUES(?,?)').run(req.user.id,total);for(const p of items){
            q('INSERT INTO order_items(order_id,product_id,name,quantity,price) VALUES(?,?,?,?,?)').run(o.lastInsertRowid,p.id,p.name,p.quantity,p.price);if(p.stock>=0)q('UPDATE products SET stock=stock-? WHERE id=?').run(p.quantity,p.id);
        }
        q('INSERT INTO mail(user_id,sender,subject,body) VALUES(?,?,?,?)').run(req.user.id,'Velthora Market','Purchase delivery',`Order #${o.lastInsertRowid} confirmed. Your purchased items are ready for the server delivery bridge.`);for(const p of items)q('INSERT INTO deliveries(order_id,user_id,item_name,quantity) VALUES(?,?,?,?)').run(o.lastInsertRowid,req.user.id,p.name,p.quantity);q('DELETE FROM cart_items WHERE user_id=?').run(req.user.id);return o.lastInsertRowid;
    }
    );const orderId=tx();res.json({
        ok:true,orderId,total,delivery:'Mailed to your portal inbox; in-game item delivery requires the Bedrock bridge to be configured.'
    }
    );
}
);
app.get('/api/mail',auth,(req,res)=>res.json(q('SELECT * FROM mail WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(req.user.id)));
app.post('/api/mail/:id/read',auth,(req,res)=>{
    q('UPDATE mail SET read_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?').run(req.params.id,req.user.id);res.json({
        ok:true
    }
    );
}
);
app.post('/api/trades',auth,(req,res)=>{
    const {
        toUsername,offer,request
    }
    =req.body||{
    }
    ;const to=q('SELECT id FROM users WHERE username=?').get(toUsername);if(!to||to.id===req.user.id)return res.status(400).json({
        error:'Choose another registered player'
    }
    );const r=q('INSERT INTO trades(from_user,to_user,offer,request) VALUES(?,?,?,?)').run(req.user.id,to.id,String(offer||'').slice(0,1000),String(request||'').slice(0,1000));q('INSERT INTO mail(user_id,sender,subject,body) VALUES(?,?,?,?)').run(to.id,req.user.username,'Trade offer',`You received trade offer #${r.lastInsertRowid}. Sign in to review it.`);res.status(201).json({
        id:r.lastInsertRowid
    }
    );
}
);
app.get('/api/trades',auth,(req,res)=>res.json(q('SELECT t.*,a.username sender,b.username recipient FROM trades t JOIN users a ON a.id=t.from_user JOIN users b ON b.id=t.to_user WHERE from_user=? OR to_user=? ORDER BY created_at DESC').all(req.user.id,req.user.id)));
app.get('/api/leaderboard',(req,res)=>res.json(q('SELECT u.username,u.level,u.rank,u.xp,u.playtime,COALESCE(w.balance,0) balance FROM users u LEFT JOIN wallets w ON w.user_id=u.id ORDER BY u.level DESC,u.xp DESC,balance DESC LIMIT 100').all()));
app.get('/api/official-release',(req,res)=>{
    const release=q('SELECT id,version,title,notes,file_name,created_at FROM official_releases ORDER BY id DESC LIMIT 1').get();
    if(!release)return res.status(404).json({error:'No backend-published official release yet'});
    res.json({...release,downloadUrl:'/api/official-release/file'});
});
app.get('/api/official-release/file',(req,res)=>{
    const release=q('SELECT file_name,file_path FROM official_releases ORDER BY id DESC LIMIT 1').get();
    if(!release||!fs.existsSync(release.file_path))return res.status(404).json({error:'Official addon file not found'});
    res.download(release.file_path,release.file_name);
});
app.get('/api/official-releases',(req,res)=>{
    const releases=q('SELECT id,version v,title,notes summary,file_name,created_at date FROM official_releases ORDER BY id DESC LIMIT 100').all();
    res.json({releases:releases.map(item=>({...item,changelogUrl:`/api/official-releases/${item.id}/changelog`}))});
});
app.get('/api/official-releases/:id/changelog',(req,res)=>{
    const release=q('SELECT version,title,changelog FROM official_releases WHERE id=?').get(req.params.id);
    if(!release)return res.status(404).json({error:'Release not found'});
    res.type('text/plain').send(`${release.title}\nVersion ${release.version}\n\n${release.changelog}`);
});
app.post('/api/admin/official-release',auth,ownerOnly,officialUpload.single('file'),(req,res)=>{
    const {version,title,notes,changelog}=req.body||{};
    if(!req.file)return res.status(400).json({error:'Choose the updated .mcaddon file.'});
    if(!/^\d+\.\d+\.\d+$/.test(String(version||'')))return res.status(400).json({error:'Version must use major.minor.patch format, for example 7.12.8.'});
    const current=q('SELECT version FROM official_releases ORDER BY id DESC LIMIT 1').get();
    if(current) {
        const parts=value=>String(value).split('.').map(Number);
        const next=parts(version),old=parts(current.version);
        const newer=next.some((part,index)=>part>(old[index]||0)&&next.slice(0,index).every((v,i)=>v===(old[i]||0)));
        if(!newer)return res.status(409).json({error:`Version ${version} must be newer than the current official release ${current.version}.`});
    }
    if(!title||!notes||!changelog||String(changelog).trim().length<10)return res.status(400).json({error:'Release title, notes and a complete changelog are required.'});
    try {
        const result=q('INSERT INTO official_releases(version,title,notes,changelog,file_name,file_path,published_by) VALUES(?,?,?,?,?,?,?)').run(String(version),String(title).slice(0,140),String(notes).slice(0,1000),String(changelog).slice(0,30000),path.basename(req.file.originalname),req.file.path,req.user.id);
        audit(req.user,'official.release.publish',`${version}:${req.file.originalname}`);
        res.status(201).json({ok:true,id:result.lastInsertRowid,version:String(version),downloadUrl:'/api/official-release/file'});
    } catch(error) {
        try{fs.unlinkSync(req.file.path);}catch{}
        if(String(error.message).includes('UNIQUE'))return res.status(409).json({error:'That release version already exists. Use a new version number.'});
        throw error;
    }
});
app.get('/api/admin/mods',auth,admin,(req,res)=>res.json(q('SELECT m.id,m.title,m.version,m.downloads,m.created_at,u.username creator FROM mods m LEFT JOIN users u ON u.id=m.creator_id ORDER BY m.created_at DESC LIMIT 200').all()));
app.get('/api/admin/posts',auth,admin,(req,res)=>res.json(q('SELECT p.id,p.title,p.body,p.created_at,u.username FROM forum_posts p LEFT JOIN users u ON u.id=p.user_id ORDER BY p.created_at DESC LIMIT 200').all()));
app.delete('/api/admin/posts/:id',auth,admin,(req,res)=>{const post=q('SELECT media_json FROM forum_posts WHERE id=?').get(req.params.id);if(!post)return res.status(404).json({error:'Post not found'});for(const media of JSON.parse(post.media_json||'[]')){try{const file=path.basename(media.url);fs.unlinkSync(path.join(UPLOADS,file));}catch{}}q('DELETE FROM forum_replies WHERE post_id=?').run(req.params.id);q('DELETE FROM forum_posts WHERE id=?').run(req.params.id);audit(req.user,'forum.post.delete',req.params.id);res.json({ok:true});});
app.get('/api/admin/overview',auth,admin,(req,res)=>res.json({
    players:q('SELECT COUNT(*) n FROM users').get().n,mods:q('SELECT COUNT(*) n FROM mods').get().n,posts:q('SELECT COUNT(*) n FROM forum_posts').get().n,orders:q('SELECT COUNT(*) n FROM orders').get().n,admins:q('SELECT u.id,u.username,u.xuid FROM admins a JOIN users u ON u.id=a.user_id').all(),recentAudit:q('SELECT * FROM audit_log ORDER BY id DESC LIMIT 30').all()
}
));
app.post('/api/admin/admins',auth,admin,(req,res)=>{
    const {
        username,xuid
    }
    =req.body||{
    }
    ;const u=q('SELECT id,xuid FROM users WHERE username=? AND xuid=?').get(username,String(xuid));if(!u)return res.status(404).json({
        error:'That player must first link their Bedrock account'
    }
    );q("UPDATE users SET role='admin' WHERE id=?").run(u.id);q('INSERT OR IGNORE INTO admins(user_id,granted_by) VALUES(?,?)').run(u.id,req.user.id);audit(req.user,'admin.grant',`${username}:${xuid}`);res.json({
        ok:true
    }
    );
}
);
app.delete('/api/admin/admins/:id',auth,admin,(req,res)=>{
    const target=q('SELECT xuid FROM users WHERE id=?').get(req.params.id);if(String(target?.xuid||'')==='2535473808293260')return res.status(403).json({error:'The Velthora SMP owner account cannot be revoked'});if(Number(req.params.id)===req.user.id)return res.status(400).json({
        error:'You cannot revoke your own admin access here'
    }
    );q("UPDATE users SET role='player' WHERE id=?").run(req.params.id);q('DELETE FROM admins WHERE user_id=?').run(req.params.id);audit(req.user,'admin.revoke',req.params.id);res.json({
        ok:true
    }
    );
}
);
app.post('/api/admin/products',auth,admin,(req,res)=>{
    const {
        name,description,price,stock=-1
    }
    =req.body||{
    }
    ;if(!name||!Number.isInteger(Number(price))||Number(price)<0)return res.status(400).json({
        error:'Name and non-negative integer price required'
    }
    );const r=q('INSERT INTO products(name,description,price,stock) VALUES(?,?,?,?)').run(String(name).slice(0,100),String(description||'').slice(0,1000),Number(price),Number(stock));audit(req.user,'shop.product.create',r.lastInsertRowid);res.status(201).json({
        id:r.lastInsertRowid
    }
    );
}
);
app.delete('/api/admin/mods/:id',auth,admin,(req,res)=>{
    const m=q('SELECT * FROM mods WHERE id=?').get(req.params.id);if(!m)return res.status(404).json({
        error:'Not found'
    }
    );q('DELETE FROM mods WHERE id=?').run(m.id);try{
        fs.unlinkSync(path.join(UPLOADS,m.file_path));
    }
    catch{
    }
    audit(req.user,'mod.delete',m.id);res.json({
        ok:true
    }
    );
}
);
app.get('/api/admin/audit',auth,admin,(req,res)=>res.json(q('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200').all()));
// WebSocket authentication via a short-lived token query parameter. Rooms: global, announcements, dm:<userId>, guild:<slug>.
server.on('upgrade',(req,socket,head)=>{
    if(!req.url.startsWith('/ws'))return socket.destroy();const u=new URL(req.url,'http://localhost');try{
        const p=jwt.verify(u.searchParams.get('token')||'',process.env.JWT_SECRET);req.userId=p.sub;wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
    }
    catch{
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');socket.destroy();
    }
}
);
wss.on('connection',(ws,req)=>{
    ws.userId=req.userId;ws.rooms=new Set();ws.on('message',raw=>{
        try{
            const m=JSON.parse(raw.toString());if(m.type==='join'){
                const room=String(m.room||'global').slice(0,80);if(room.startsWith('dm:')){
                    const parts=room.split(':');if(parts.length!==3||!parts[1].match(/^\d+$/)||!parts[2].match(/^\d+$/)||![Number(parts[1]),Number(parts[2])].includes(ws.userId))return;const peer=Number(parts[1])===ws.userId?Number(parts[2]):Number(parts[1]);if(!q("SELECT 1 FROM friend_requests WHERE status='accepted' AND ((from_user=? AND to_user=?) OR (from_user=? AND to_user=?))").get(ws.userId,peer,peer,ws.userId))return;
                }
                if(room.startsWith('guild:')){
                    const slug=room.slice(6);if(!q('SELECT 1 FROM guild_members WHERE guild=? AND user_id=?').get(slug,ws.userId))return;
                }
                ws.rooms.add(room);ws.send(JSON.stringify({
                    type:'joined',room
                }
                ));return;
            }
            if(m.type==='message'){
                const room=String(m.room||'global').slice(0,80);if(!ws.rooms.has(room)||typeof m.body!=='string'||!m.body.trim())return;const body=m.body.trim().slice(0,2000);let recipient=null,guild=null;if(room.startsWith('dm:')){
                    const pair=room.split(':').slice(1).map(Number);recipient=pair.find(id=>id!==ws.userId);
                }
                else if(room.startsWith('guild:'))guild=room.slice(6);q('INSERT INTO messages(room,user_id,recipient_id,guild,body) VALUES(?,?,?,?,?)').run(room,ws.userId,recipient,guild,body);const out={
                    type:'message',room,user_id:ws.userId,username:q('SELECT username FROM users WHERE id=?').get(ws.userId)?.username,body,at:new Date().toISOString()
                }
                ;sendRoom(room,out);
            }
        }
        catch{
        }
    }
    );
}
);
app.use('/uploads',express.static(UPLOADS,{
    fallthrough:false
}
));
app.use((err,req,res,next)=>{
    console.error(err);res.status(err.status||500).json({
        error:err.message||'Server error'
    }
    );
}
);
// Bootstrap the configured owner account only from deployment environment. No password is embedded in source.
const OWNER_USERNAME='SoulLibrarian71';
const OWNER_XUID='2535473808293260';
{
    const configuredXuid=String(process.env.ADMIN_XUID||OWNER_XUID);
    const existing=q('SELECT * FROM users WHERE xuid=?').get(OWNER_XUID);
    if(existing){
        q("UPDATE users SET role='admin',username=? WHERE id=?").run(OWNER_USERNAME,existing.id);
        q('INSERT OR IGNORE INTO admins(user_id) VALUES(?)').run(existing.id);
    }
    else if(process.env.ADMIN_PASSWORD_HASH&&process.env.ADMIN_PASSWORD_HASH.startsWith('$2')){
        const r=q("INSERT INTO users(username,xuid,password_hash,role) VALUES(?,?,?,'admin')").run(OWNER_USERNAME,OWNER_XUID,process.env.ADMIN_PASSWORD_HASH);
        q('INSERT INTO admins(user_id) VALUES(?)').run(r.lastInsertRowid);
        q('INSERT INTO wallets(user_id,balance) VALUES(?,0)').run(r.lastInsertRowid);
    }
}
// Seed the initial official release from the bundled deployment asset. Later owner uploads supersede it.
if(q('SELECT COUNT(*) n FROM official_releases').get().n===0) {
    const seedFile=path.resolve(ROOT,'seed/Kaelthor_RPG_Expansion_7.12.7_VELTHORA_SMP.mcaddon');
    const seedLog=path.resolve(ROOT,'seed/CHANGELOG_7.12.7.txt');
    if(fs.existsSync(seedFile)&&fs.existsSync(seedLog)) {
        q('INSERT OR IGNORE INTO official_releases(version,title,notes,changelog,file_name,file_path) VALUES(?,?,?,?,?,?)').run(
            '7.12.7','Kaelthor RPG Expansion 7.12.7','Added /kaelthor:version with Velthora SMP server details.',fs.readFileSync(seedLog,'utf8'),path.basename(seedFile),seedFile
        );
    }
}
server.listen(PORT,()=>console.log(`Velthora SMP API listening on ${PORT}`));
