function totalBalanceLabel(bosses) {
    let cents=0n;
    for(const b of Object.values(bosses))cents+=BigInt(asFen(b.remaining));
    return '¥'+(cents/100n)+'.'+String(cents%100n).padStart(2,'0');
}
function downloadJSON(text, name) {
    const blob = new Blob(['\uFEFF', text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}

// Bound textarea layout work only. Validation, copying and saving use the
// entire original string, including data outside the displayed excerpt.
function previewText(text) {
    return text.length > 512 * 1024 ? text.slice(0, 4096) + '\n…（仅预览开头，操作使用完整数据）' : text;
}

class Backup {
    constructor(app) {
        this.app = app;
        this.manager = app.manager;
        this.version = 0;
        bind({
            'export-data-btn': () => this.showExportModal(),
            'copy-export-data-btn': () => this.copyExportData(),
            'download-export-file-btn': () => this.downloadExportFile(),
            'import-data-btn': () => this.showImportModal(),
            'confirm-import-btn': () => this.checkImport(),
            'open-storage': () => this.showStorage(),
            'persist-ledger': () => this.persistence(true),
            'recover-deleted': () => this.restoreDeleted(),
            'preview-checkpoint':()=>this.previewCheckpoint(),
            'download-checkpoint': () => this.downloadCheckpoint(),
            'backup-now': () => { closeDialog(); return this.showExportModal(); }
        });
        on('import-file-input', 'change', e => this.handleImportFileSelection(e.target.files[0]));
        on('import-data', 'input', () => {
            this.version++;
            this.resetImportFileState();
            this.refreshImportValidation();
        });
        on('import-modal', 'dismiss', () => {
            this.preview=null;
            this.version++;
            this.resetImportFileState();
            $('import-data').value = '';
            this.setImportValidateState('idle', '等待数据');
        });
        on('export-modal', 'dismiss', () => {
            this.exportText = null;
            this.version++;
            $('export-data-preview').value = '';
        });
    }

    showStorage() {
        if(this.manager.store.remote)return ownerHub();
        const { bossCount, recordCount, savedAt, deleted, backupAt } = this.manager.head;
        $('ledger-stats').textContent = `本机账本 · ${bossCount} 位老板 · ${recordCount} 条流水`;
        $('ledger-date').textContent = '上次保存 ' + new Date(savedAt).toLocaleString('zh-CN');
        $('deleted-details').textContent = deleted
            ? `${deleted.name} · 余额 ${this.manager.formatMoney(deleted.remaining)} 元 · ${deleted.count} 条流水。再次删除或导入会替换此记录。`
            : '暂无可以恢复的老板。';
        $('recover-deleted').hidden = !deleted;
        $('deleted-details').parentElement.hidden=!deleted;
        $('checkpoint-details').textContent = backupAt
            ? new Date(backupAt).toLocaleString('zh-CN') + ' 导入前自动保留。可下载后核对，再通过导入恢复。'
            : '每次导入会保留替换前的完整账本，仅保留最近一次。';
        $('preview-checkpoint').hidden=$('download-checkpoint').hidden = !backupAt;
        openDialog('storage-modal');
        return this.persistence(false);
    }

    async persistence(request) {
        const button = $('persist-ledger');
        const status = $('persistence-state');
        const storage = navigator.storage;
        button.disabled = true;
        try {
            const persisted = request ? await storage.persist() : await storage?.persisted?.();
            status.textContent = persisted ? '浏览器已授予持久存储。'
                : !storage?.persist ? '当前浏览器不支持申请持久存储。'
                : request ? '浏览器未授予持久存储，请定期导出。' : '当前为普通本机存储。';
            button.hidden = Boolean(persisted) || !storage?.persist;
        } catch {
            status.textContent = '无法确认持久存储状态，请定期导出。';
        } finally {
            button.disabled = false;
        }
    }

    async restoreDeleted() {
        const name = await this.manager.restoreDeleted();
        closeDialog();
        $('boss-search').value = '';
        this.app.directory.filter();
        this.app.directory.refresh();
        notify(`已恢复老板“${name}”和全部流水`);
    }

    async previewCheckpoint(){
        const head=this.manager.head;
        const text=await this.manager.store.beforeImport(head.version);
        if(!text||this.manager.head!==head||dialogs.at(-1)!==$('storage-modal'))return;
        closeDialog();
        this.showImportModal();
        this.importText=text;
        $('import-data').value=previewText(text);
        $('import-data').readOnly=true;
        $('import-file-name').textContent='上次导入前 · '+new Date(head.backupAt).toLocaleString('zh-CN');
        this.refreshImportValidation();
    }

    async downloadCheckpoint() {
        const text = await this.manager.store.beforeImport(this.manager.head.version);
        downloadJSON(text, 'CCM导入前备份_' + this.manager.head.backupAt.slice(0, 10) + '.json');
    }

    getExportFileName() {
        const date = new Date().toISOString().slice(0, 10);
        return `CCM01测试账本_${date}.json`;
    }

    async showExportModal() {
        const version = ++this.version;
        const copy = $('copy-export-data-btn');
        const save = $('download-export-file-btn');
        copy.disabled = save.disabled = true;
        $('export-summary-text').textContent = '正在核对流水并生成备份…';
        openDialog('export-modal');
        try {
            const text = await this.manager.exportData();
            if (version !== this.version) return;
            this.exportText = text;
            $('export-data-preview').value = previewText(text);
            this.renderExportSummary(text);
            copy.disabled = save.disabled = false;
        } catch (error) {
            if (version === this.version) $('export-summary-text').textContent = storageMessage(error);
        }
    }

    renderExportSummary(data) {
        const el = $('export-summary-text');
        if (!el) return;
        const stats = this.manager.getDataStats();
        const bytes = new Blob([data || '']).size;
        const sizeText = bytes >= 1024 * 1024
            ? `${(bytes / 1024 / 1024).toFixed(2)} MB`
            : `${(bytes / 1024).toFixed(1)} KB`;
        const dateText = new Date().toLocaleString('zh-CN');
        el.textContent = `共 ${stats.bossCount} 位老板、${stats.recordCount} 条记录，约 ${sizeText}。导出时间 ${dateText}。`;
        if (stats.bossCount > 50 || bytes > 5 * 1024 * 1024 || Object.values(this.manager.bosses).some(row => row.count > 5000)) {
            el.textContent += '此备份超过旧版限制，请使用新版恢复，以免缺失记录。';
        }
    }

    renderImportSummary() {
        const el = $('import-summary-text');
        if (!el) return;
        if(this.manager.store.remote){
            $('import-file-help').textContent='支持 JSON 或 TXT 文件。导入不会更改原文件。';
            el.textContent='只允许将虚构测试备份迁入空白在线账本。选文件后先在本机校验，确认后才上传。请另存未结批次、回执、图文方案和底图。';return;
        }
        const stats = this.manager.getDataStats();
        el.innerHTML = `导入会<strong>整体替换</strong>当前全部数据。当前共有 ${stats.bossCount} 位老板、${stats.recordCount} 条记录。`;
        el.append(' 仅用测试备份。图文模板与底图需单独处理。');
        if (this.manager.batch||this.app.dispatch.hasDraft()||this.app.dispatch.drafts.size||this.app.sharing.receipt) {
            el.append(' 导入会清空草稿、本批订单及回执，请先留存。');
        }
    }

    setImportValidateState(state, text) {
        const pill = $('import-validate-pill');
        pill.className = 'is-' + state;
        pill.textContent = text;
        $('confirm-import-btn').disabled = state !== 'ok';
    }

    refreshImportValidation() {
        this.preview=null;
        const raw = this.importText || $('import-data').value;
        if (!raw.trim()) {
            this.setImportValidateState('idle', '等待数据');
            return;
        }
        const result = this.manager.validateImportPayload(raw, true);
        if (result.ok) {
            this.preview={text:raw,...result};
            this.setImportValidateState('ok', `可导入 ${result.bossCount} 位老板 / ${result.recordCount} 条记录`);
        } else {
            this.setImportValidateState('error', result.message);
        }
    }

    async copyExportData() {
        const copied = await copyText(this.exportText);
        if ($('export-modal').open) notify(copied ? '备份数据已复制' : '复制失败，请下载完整备份文件', !copied);
        return copied;
    }

    downloadExportFile() {
        downloadJSON(this.exportText, this.getExportFileName());
        notify('已请求下载 JSON 备份文件');
    }

    resetImportFileState() {
        this.manager.discardImport();
        this.importText = null;
        $('import-data').readOnly = false;
        const input = $('import-file-input');
        const name = $('import-file-name');
        if (input) input.value = '';
        if (name) {
            name.textContent = '尚未选择文件';
            name.classList.remove('loaded');
        }
    }

    showImportModal() {
        if(this.manager.store.remote&&(this.manager.head.bossCount||this.manager.batch)){
            return notify('为保护历史和授权，在线恢复请先新建空白账本。',true);
        }
        $('import-title').textContent=this.manager.store.remote?'迁入虚构测试账本':'导入数据';
        this.preview=null;
        this.resetImportFileState();
        $('import-data').value = '';
        this.renderImportSummary();
        this.setImportValidateState('idle', '等待数据');
        openDialog('import-modal');
    }

    readTextFile(file) {
        if (file && typeof file.text === 'function') return file.text();
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
            reader.readAsText(file, 'utf-8');
        });
    }

    async handleImportFileSelection(file) {
        const version = ++this.version;
        this.manager.discardImport();
        const fileName = $('import-file-name');
        if (!file) {
            this.resetImportFileState();
            $('import-data').value = '';
            this.setImportValidateState('idle', '等待数据');
            return;
        }
        this.importText = null;
        $('import-data').readOnly = false;
        $('import-data').value = '';
        this.setImportValidateState('idle', '等待数据');
        const normalizedName = String(file.name || '').trim();
        const lowerName = normalizedName.toLowerCase();
        const acceptedType = !file.type || ['application/json', 'text/json', 'text/plain', 'application/octet-stream'].includes(file.type);
        if ((!lowerName.endsWith('.json') && !lowerName.endsWith('.txt')) || !acceptedType) {
            this.resetImportFileState();
            notify('请选择 JSON 备份文件', true);
            return;
        }
        if (!Number.isFinite(file.size) || file.size <= 0) {
            this.resetImportFileState();
            notify('备份文件为空或大小无效', true);
            return;
        }
        this.setImportValidateState('idle', '正在读取文件…');
        try {
            const content = (await this.readTextFile(file)).replace(/^\uFEFF/, '');
            if (version !== this.version) return;
            if (!content.trim()) throw new Error('文件内容为空');
            const preview = previewText(content);
            if (preview !== content) {
                this.importText = content;
                $('import-data').readOnly = true;
            }
            $('import-data').value = preview;
            fileName.textContent = `已读取：${normalizedName}`;
            fileName.classList.add('loaded');
            this.refreshImportValidation();
        } catch (error) {
            if (version !== this.version) return;
            this.resetImportFileState();
            $('import-data').value = '';
            this.refreshImportValidation();
            notify(`文件读取失败：${error.message || '格式无效'}`, true);
        }
    }

    checkImport(){
        const incoming=this.preview,head=this.manager.head,app=this.app;
        if(!incoming||incoming.text!==(this.importText||$('import-data').value))return this.refreshImportValidation();
        const batch=this.manager.batch;
        const remain=batch?.orders.filter(o=>o.paid===null).length||0;
        const pending=app.dispatch.hasDraft()||app.dispatch.drafts.size;
        const receipts=batch?.receipts.length||Number(!!app.sharing.receipt);
        const changes=kv('当前账本',this.manager.config.clubName)+
            kv('导入后',incoming.club)+kv('老板人数',head.bossCount+' → '+incoming.bossCount)+
            kv('记录笔数',head.recordCount+' → '+incoming.recordCount)+
            kv('合计余额',totalBalanceLabel(this.manager.bosses)+' → '+incoming.balance);
        const losses=[pending?'单笔草稿':'',remain?remain+' 笔未结订单':'',receipts?'已生成的回执':''].filter(Boolean);
        const caution=losses.length?'<p class="warning">将清除'+losses.join('、')+'，无法用账本备份找回。</p>':'';
        const times=incoming.noTimestamp?'<p class="warning">备份缺少部分时间，旧格式会使用导入时间补齐。</p>':'';
        if(this.manager.store.remote){
            if(losses.length)return notify('请先留存并处理草稿、批次和回执。',true);
            return confirmSheet('迁入空白在线账本？',changes+times+
                '<p class="warning">仅限虚构数据。确认后将上传到独立的测试数据库。不能用其他备份覆盖已迁入的记录。</p>'+
                '<label class="tick"><input type="checkbox" id="test-only">已核对人数和余额，确认全部为虚构测试数据</label>',
                '上传并核对',async()=>{
                    if(!$('test-only').checked)throw new Error('请确认备份中没有真实资料。');
                    if(this.manager.head!==head||this.preview!==incoming)throw conflict();
                    closeDialog();await this.importData();
                });
        }
        confirmSheet('替换本机账本？',changes+caution+times+
            '<p class="hint">系统仅保留最近一次导入前的账本，可在「存储与恢复」里找回。模板与底图不会被替换。</p>',
            '确认替换',async()=>{
                if(this.manager.head!==head||this.preview!==incoming||
                    (this.importText||$('import-data').value)!==incoming.text)throw conflict();
                closeDialog();
                await this.importData();
            },{danger:true});
    }

    async importData() {
        const manager = this.manager;
        if (!await manager.importData(this.importText || $('import-data').value)) {
            this.refreshImportValidation();
            return notify('数据导入失败：' + manager.lastImportError, true);
        }
        closeDialog();
        this.app.sharing.setReceipt(null);
        this.app.work.reset();
        this.app.dispatch?.discardAll();
        this.app.accounts.scope=null;
        this.app.accounts.cached=null;
        this.app.accounts.all.set([]);this.app.accounts.all.reset();
        $('vip-note').value = $('exchange-coin').value = '';
        $('co-holder').value = manager.currentBoss ? manager.bosses[manager.currentBoss].coHolder : '🈚️';
        this.app.orders.clear();
        this.app.renderClub();
        $('boss-search').value = '';
        this.app.directory.refresh();
        this.app.directory.filter();
        const { bossCount, recordCount } = manager.getDataStats();
        notify(`数据导入成功：${bossCount} 位老板 / ${recordCount} 条记录`);
    }
}
