class ClubCardApp {
    constructor() {
        initDialogs();
        on('cloud-modal','dismiss',()=>$('cloud-body').replaceChildren());
        this.manager = new BossManager();
        this.ready = this.start();
    }

    async start() {
        const m = this.manager;
        try {
            await m.initialize(() => {
                m.closed = true;
                reportFailure(new Error('数据库连接已关闭。请刷新并核对最后一笔记录。'));
            });
        } catch (error) {
            if(m.store?.remote){
                $('startup').innerHTML='<h2>在线账本暂时无法打开</h2><p id="online-error"></p><button class="primary" id="retry-open">重新连接</button><button id="switch-book">登录或切换账本</button>';
                showValue('online-error',error.message);
                $('retry-open').onclick=()=>location.reload();
                $('switch-book').onclick=()=>ownerLogin(error.message);
                if(error.status===401)ownerLogin(error.message);
            }else this.showRecovery(error);
            return false;
        }
        this.directory = new Directory(this);
        this.orders = new Orders(this);
        this.sharing = new ReceiptSharing();
        this.work = new Workbench(this);
        this.schemes = new SchemeEditor(m, () => this.orders.render());
        this.backup = new Backup(this);
        this.renderClub();
        this.studio = new ReceiptStudio(this);
        await this.studio.load();
        this.live = new LiveReceipt(this);
        this.look = new Appearance('manager');
        this.sharing.connect(this.look);
        this.slip = new Souvenir(this.look);
        this.accounts = new Accounts(this);
        this.dispatch = new Dispatch(this);
        this.desk = new Desk(this);
        this.directory.refresh();
        this.bindEvents();
        this.watchWrites();
        enableOnline(this);
        $('startup').hidden = true;
        for (const area of document.querySelectorAll('body > header, main, body > footer')) area.hidden = false;
        this.saved();
        this.live.sync();
        if (m.migrated) notify(`已迁移 ${m.head.bossCount} 位老板、${m.head.recordCount} 条记录，旧版原件已保留`);
        return true;
    }

    showRecovery(error) {
        const m = this.manager;
        const message = $('startup-message');
        $('startup').querySelector('h2').textContent = '账本暂时无法打开';
        message.textContent = storageMessage(error) + ' 请勿清除网站数据。';
        $('startup-actions').hidden = false;
        $('reload-ledger').onclick = () => location.reload();
        let legacy;
        try {
            const config = localStorage.getItem('ccm01.clubCardConfig');
            const bosses = localStorage.getItem('ccm01.clubCardBosses');
            if (config !== null || bosses !== null) {
                legacy = JSON.stringify({ clubCardConfig: config, clubCardBosses: bosses }, null, 2);
            }
        } catch { /* The browser may deny access to both storage APIs. */ }
        $('rescue-legacy').hidden = !legacy;
        $('rescue-legacy').onclick = () => downloadJSON(legacy, 'CCM旧版原始数据.json');
        if (m.store && !m.emptyDatabase) {
            // The previous ledger may still be readable even if the current
            // directory or history count fails validation.
            m.store.beforeImport().then(text => {
                if (!m.validateImportPayload(text).ok) return;
                $('rescue-checkpoint').hidden = false;
                $('rescue-checkpoint').onclick = () => downloadJSON(text, 'CCM导入前备份.json');
            }).catch(() => {});
        }
        // Never replace a database we could not read. Only an inspected, empty
        // database can be seeded with a user-selected backup here.
        $('rescue-label').hidden = !m.emptyDatabase;
        $('rescue-file').disabled = !m.emptyDatabase;
        $('rescue-file').onchange = async event => {
            const file = event.target.files[0];
            if (!file) return;
            event.target.disabled = true;
            try {
                const data = m.decodeBackup(await file.text());
                const { bossCount, recordCount } = m.getDataStats(data.bosses);
                if (!confirm(`从备份恢复 ${bossCount} 位老板、${recordCount} 条记录？旧版原始数据仍会保留。`)) return;
                await m.store.write(0, { type: 'replace', ...data });
                m.markInitialized();
                location.reload();
            } catch (failure) {
                message.textContent = '未恢复。' + storageMessage(failure);
            } finally {
                event.target.disabled = false;
                event.target.value = '';
            }
        };
    }

    saved(type) {
        const state = $('storage-state');
        state.classList.remove('danger');
        state.innerHTML = this.manager.store.remote?'<i></i>在线账本 · 已同步':'<i></i>本机账本 · 已保存';
        if (this.manager.markerUnavailable) state.textContent = '已保存到数据库，浏览器限制了迁移标记写入';
        if (type === 'config') this.work.home.head = this.manager.head;
        else this.work?.home.render();
        this.dispatch?.refresh();
        if (type === 'batch' || (this.manager.batch && this.sharing.live && type !== 'config')) this.live.sync();
    }

    watchWrites() {
        const m = this.manager;
        let frozen = false;
        m.onBusy = (busy, type, committed) => {
            frozen = busy && type !== 'config';
            document.body.setAttribute('aria-busy', String(busy));
            if (busy) $('storage-state').textContent = '正在保存…';
            else if (committed) this.saved(type);
            else {
                $('storage-state').classList.add('danger');
                $('storage-state').textContent = m.store.pending?'本次结果待核对':'本次未保存，请查看提示';
                if (type === 'config') {
                    this.renderClub();
                    this.schemes.render();
                }
            }
        };
        // Keep the exact receipt inputs stable until commit, including while
        // an import is preparing its recovery copy. Do not queue double taps.
        for (const name of ['click', 'submit', 'beforeinput', 'keydown', 'cancel', 'paste', 'drop']) {
            document.addEventListener(name, e => {
                if (!frozen) return;
                if (this.orders.savingPaste && e.target === $('operation-project') &&
                    (name === 'paste' || (name === 'keydown' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v'))) return;
                e.preventDefault();
                e.stopImmediatePropagation();
            }, true);
        }
        window.addEventListener('beforeunload', event => {
            if (m.busy) {
                event.preventDefault();
                event.returnValue = true;
            }
        });
    }

    bindEvents() {
        const manager = this.manager;
        bind({
            'club-btn': () => openDialog('club-modal'),
            'lock-btn': async () => {
                const locked = await manager.toggleLock();
                this.renderClub();
                notify(locked ? '俱乐部名称已锁定' : '俱乐部名称已解锁');
            },
            'copy-and-consume-btn': () => this.dispatch.confirm(),
            'copy-only': async () => {
                const copied = await this.copyCardToClipboard();
                if (!copied) {
                    if (this.sharing.receipt && this.sharing.live) {
                        this.work.showText(this.sharing.text(this.sharing.receipt), '上次生成的小票');
                    } else this.sharing.showText();
                }
                notify(copied ? '模板已复制，未扣款' : '复制失败，请手动复制模板', !copied);
            },
            'recharge-btn': () => this.dispatch.confirm(),
            'update-info-btn': () => this.updateBossInfo(),
            'clear-all-inputs-btn': () => {
                this.dispatch.clear();
                notify('已清空本笔输入，其他草稿不变');
            }
        });
        on('club-name', 'change', async e => {
            await manager.updateClubName(e.target.value);
            this.renderClub();
            notify('俱乐部名称已更新');
        });
        on('club-name', 'keydown', e => {
            if (e.key === 'Enter' && !e.isComposing) e.target.blur();
        });
        on('auto-lock', 'change', async e => {
            const saved = await manager.setAutoLock(e.target.checked);
            this.renderClub();
            if (!saved) return notify('保存失败，设置未更改', true);
            notify(e.target.checked ? '已启用启动时自动锁定' : '已禁用启动时自动锁定');
        });
    }

    renderClub() {
        const { locked, clubName, autoLock } = this.manager.config;
        const changed = $('club-label').textContent !== clubName || $('club-name').value !== clubName;
        $('club-name').value = $('club-label').textContent = clubName;
        if (changed && this.live) {
            this.live.sync();
            this.studio.showSource();
        }
        $('club-name').disabled = locked;
        $('auto-lock').checked = autoLock;
        renderLock('lock-btn', locked);
    }

    selectBoss(name) { this.directory.select(name); }

    async recharge(meta = {}) {
        if (!this.manager.currentBoss) return notify('请先选择一位老板', true);
        const input = $('operation-amount');
        const amount = this.manager.parseMoney(input.value);
        if (amount === null) return notify('请输入有效的金额', true);
        if (!await this.manager.recharge(amount, $('vip-note').value, meta)) return notify('充值失败', true);
        this.directory.refresh();
        this.generateCard('recharge');
        input.value = $('vip-note').value = '';
        this.dispatch.completed();
        this.orders.warn();
        notify(`已充值 ${yuan(asFen(amount))} · 可查看小票`);
    }

    async updateBossInfo() {
        if (!this.manager.currentBoss) return notify('请先选择一位老板', true);
        if (!await this.manager.updateBossInfo($('co-holder').value, $('vip-note').value)) {
            return notify('保存失败，老板信息未修改', true);
        }
        this.directory.refresh();
        this.generateCard();
        notify('老板信息已更新');
    }

    async copyAndConsume(meta = {},gift = false) {
        if (this.manager.busy) return;
        if (this.orders.wrongAccount()) return notify('订单与选中老板不符，已停止扣款。请选回原老板或进入分单核对。', true);
        if (this.manager.batch && !$('operation-amount').value && !$('operation-project').value && !this.manager.currentProjects.length) {
            return this.work.open();
        }
        const debit = this.manager.consume({
            amount: $('operation-amount').value,
            project: $('operation-project').value,
            note: $('vip-note').value, gift, meta
        });
        const image = this.sharing.format === 'image';
        const clipboard = this.manager.busy && (!image || supportsPngCopy())
            ? prepareClipboard(image ? 'image/png' : 'text/plain') : null;
        let result;
        try {
            result = await debit;
        } catch (error) {
            clipboard?.cancel();
            throw error;
        }
        if (!result.success) {
            clipboard?.cancel();
            return notify(result.message, true);
        }
        this.generateCard(gift?'gift':'consume');
        const pending = this.sharing.afterDebit(clipboard, image, result.message);
        $('vip-note').value = '';
        const settled = this.work.singleOrders;
        this.orders.clear(true);
        this.work.singles(settled, true);
        this.dispatch.completed();
        this.directory.refresh();
        await pending;
    }

    generateCard(mode = '') {
        const { config, currentBoss, bosses, currentProjects } = this.manager;
        if (!currentBoss) return notify('请先选择一位老板', true);
        const manual = $('operation-project').value;
        let projectText = '';
        if (mode !== 'recharge') {
            projectText = currentProjects.length
                ? this.manager.generateMultiProjectText(currentProjects)
                : (manual ? '\n' + manual : mode==='consume' ? '\n未指定项目' : '');
        }
        const amount = currentProjects.length&&!$('legacy-rounding').checked ? this.manager.getCurrentProjectsTotal().toFixed(2) : $('operation-amount').value;
        const data = makeReceipt({
            boss: bosses[currentBoss], clubName: config.clubName, mode,
            amountInput: mode ? amount : '', vipNoteInput: $('vip-note').value,
            exchangeCoinInput: $('exchange-coin').value, projectText, now: this.dispatch.time()
        });
        this.present(data);
    }

    present(data) {
        this.live.hold();
        const receipt = $('card-content');
        this.sharing.setReceipt(data);
        receipt.scrollTop = 0;
        this.sharing.labelOwner(this.manager.currentBoss);
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            receipt.animate?.([{ opacity: 0.5, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }], 190);
        }
    }

    copyCardToClipboard() {
        const { sharing } = this;
        return sharing.receipt ? copyText(sharing.text(sharing.receipt)) : false;
    }
}

window.app = new ClubCardApp();
