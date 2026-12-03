/* 面试综合助手 - 前端逻辑（岗位列表 + 详情 + 新增解析） */
(function () {
  'use strict';

  const MAX_FILES = 4;
  const MAX_SIZE = 10 * 1024 * 1024;

  const MODULES = {
    jobs: {
      title: '岗位列表',
      desc: '展示你解析的全部岗位数据，点击任意记录查看详情；支持新增解析、修改与删除',
    },
    detail: {
      title: '岗位详情',
      desc: '查看岗位的完整解析信息与面试进度，可直接编辑或删除',
    },
    profile: {
      title: '能力画像',
      desc: '上传简历或输入自我介绍，AI 识别你的能力并持久化；选择目标岗位后生成 5 个推荐就业方向',
    },
    resume: {
      title: '生成简历与优化',
      desc: '上传简历文件可优化现有简历；直接描述岗位与经历可从零生成一份简历',
    },
    exam: {
      title: '题库练习',
      desc: '从学习计划某天的「开启今日练习」进入，完成当天题目并自动回写完成状态',
    },
    studyplan: {
      title: '制定学习计划',
      desc: '查看推荐方向，选择岗位生成 7 天学习计划并写入系统；支持开始今日练习与作答批改',
    },
  };

  const state = {
    files: [],           // 待解析图片 {file, url}
    user: null,
    currentModule: 'profile',
    records: [],         // 当前用户全部记录
    editingId: null,     // 正在编辑的记录 id
    detailId: null,      // 正在查看详情的记录 id
  };

  const $ = (id) => document.getElementById(id);

  // ---------- 通用 ----------
  function toast(msg, isError) {
    const el = $('toast');
    el.textContent = msg;
    el.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => {
      el.className = 'toast';
    }, 2600);
  }

  async function api(path, options = {}) {
    const opts = Object.assign({ credentials: 'same-origin' }, options);
    const resp = await fetch(path, opts);
    let data = null;
    try {
      data = await resp.json();
    } catch (e) {
      /* ignore */
    }
    if (resp.status === 401) {
      location.href = '/login.html';
      throw new Error('未登录');
    }
    if (!resp.ok || (data && data.code !== 200)) {
      throw new Error((data && data.message) || `请求失败(${resp.status})`);
    }
    return data ? data.data : null;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openLightbox(src) {
    $('lightboxImg').src = src;
    $('lightbox').classList.add('show');
  }
  $('lightbox').addEventListener('click', () => $('lightbox').classList.remove('show'));

  // ---------- 模块切换 ----------
  function switchModule(name) {
    if (!MODULES[name]) return;
    state.currentModule = name;
    // 题库练习是学习计划的子页面，左侧保持「制定学习计划」高亮
    const activeMenu = name === 'exam' ? 'studyplan' : name;
    document.querySelectorAll('.menu-item').forEach((m) => {
      m.classList.toggle('active', m.getAttribute('data-module') === activeMenu);
    });
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    const panel = $('panel-' + name);
    if (panel) panel.classList.add('active');
    $('pageTitle').textContent = MODULES[name].title;
    $('pageDesc').textContent = MODULES[name].desc;
    $('sidebar').classList.remove('open');
    window.scrollTo(0, 0);
    if (name === 'profile') loadProfile();
    if (name === 'studyplan') loadStudyDays();
  }

  document.querySelectorAll('.menu-item').forEach((item) => {
    item.addEventListener('click', () => {
      // 从详情返回时点击菜单回到列表
      switchModule(item.getAttribute('data-module'));
      if (item.getAttribute('data-module') === 'jobs') loadJobs();
    });
  });

  $('mobileMenuBtn').addEventListener('click', () => $('sidebar').classList.toggle('open'));

  // ---------- 岗位列表 ----------
  async function loadJobs() {
    const sub = $('jobsSub');
    try {
      const records = await api('/api/records');
      state.records = records || [];
      sub.textContent = state.records.length
        ? `共 ${state.records.length} 条记录（仅显示你本人的数据），点击行查看详情；右侧可开始模拟练习或查看掌握报告`
        : '暂无记录，点击右上角「＋ 新增解析」开始';
      renderJobsTable(state.records);
    } catch (err) {
      sub.textContent = '';
      $('jobsTbody').innerHTML = `<tr><td colspan="16" class="empty">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function renderJobsTable(records) {
    const tbody = $('jobsTbody');
    if (!records.length) {
      tbody.innerHTML = `<tr><td colspan="16" class="empty">暂无记录，点击右上角「＋ 新增解析」开始</td></tr>`;
      return;
    }
    tbody.innerHTML = records
      .map((r) => {
        const skills = (r.skills || [])
          .map((s) => `<span class="mini-chip">${escapeHtml(s)}</span>`)
          .join('');
        return `
        <tr class="row-clickable" data-id="${r.id}">
          <td>${r.id ?? ''}</td>
          <td class="td-strong">${escapeHtml(r.job_title || '-')}</td>
          <td>${escapeHtml(r.company || '-')}</td>
          <td class="td-salary">${escapeHtml(r.salary_range || '-')}</td>
          <td>${escapeHtml(r.location || '-')}</td>
          <td>${escapeHtml(r.experience_requirement || '-')}</td>
          <td>${escapeHtml(r.education_requirement || '-')}</td>
          <td class="td-skills">${skills || '-'}</td>
          <td>${r.job_url ? `<a class="record-link" href="${escapeHtml(r.job_url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">链接 ↗</a>` : '-'}</td>
          <td>${escapeHtml(r.interview_scheduled || '-')}</td>
          <td>${escapeHtml(r.first_round_passed || '-')}</td>
          <td>${escapeHtml(r.interview_passed || '-')}</td>
          <td class="td-time">${escapeHtml(r.created_at || '')}</td>
          <td class="td-actions">
            <button class="link-btn" data-edit="${r.id}" onclick="event.stopPropagation()">编辑</button>
            <button class="link-btn danger" data-del="${r.id}" onclick="event.stopPropagation()">删除</button>
          </td>
          <td class="review-col">
            <a class="btn" href="/review-practice.html?job_record_id=${r.id}&job=${encodeURIComponent(r.job_title || '')}&v=20261202k" onclick="event.stopPropagation()">开始练习</a>
          </td>
          <td class="review-col">
            <a class="btn btn-ghost" href="/review-report.html?job_record_id=${r.id}&job=${encodeURIComponent(r.job_title || '')}&v=20261202k" onclick="event.stopPropagation()">掌握报告</a>
          </td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('tr.row-clickable').forEach((tr) => {
      tr.addEventListener('click', () => openDetail(Number(tr.getAttribute('data-id'))));
    });
    tbody.querySelectorAll('button[data-edit]').forEach((b) =>
      b.addEventListener('click', () => openEdit(Number(b.getAttribute('data-edit'))))
    );
    tbody.querySelectorAll('button[data-del]').forEach((b) =>
      b.addEventListener('click', () => deleteRecord(b.getAttribute('data-del')))
    );
  }

  // ---------- 记录查找 ----------
  function findRecord(id) {
    return (state.records || []).find((r) => Number(r.id) === Number(id));
  }

  // ---------- 岗位详情 ----------
  function renderDetail(rec) {
    const skills = (rec.skills || []).map((s) => `<span class="skill-chip">${escapeHtml(s)}</span>`).join('');
    const resp = (rec.responsibilities || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');
    const reqs = (rec.requirements || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');

    const meta = [
      rec.location ? `<span class="meta-tag">📍 ${escapeHtml(rec.location)}</span>` : '',
      rec.experience_requirement ? `<span class="meta-tag">💼 ${escapeHtml(rec.experience_requirement)}</span>` : '',
      rec.education_requirement ? `<span class="meta-tag">🎓 ${escapeHtml(rec.education_requirement)}</span>` : '',
    ].join('');

    const img = rec.image_url
      ? `<img class="detail-img" src="${escapeHtml(rec.image_url)}" data-img="${escapeHtml(rec.image_url)}" alt="岗位截图" />`
      : '';

    const link = rec.job_url
      ? `<a class="record-link" href="${escapeHtml(rec.job_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(rec.job_url)} ↗</a>`
      : '<span class="muted">未填写</span>';

    const iv = (label, value) => `
      <div class="interview-cell">
        <div class="ic-label">${label}</div>
        <div class="ic-value">${escapeHtml(value === '是' ? '是' : '否')}</div>
      </div>`;

    $('detailBody').innerHTML = `
      <div class="detail-top">
        <div class="detail-main">
          <h2 class="detail-title">${escapeHtml(rec.job_title || '未识别岗位')}</h2>
          ${rec.company ? `<div class="record-company">🏢 ${escapeHtml(rec.company)}</div>` : ''}
          <div class="record-salary">${escapeHtml(rec.salary_range || '薪资未识别')}</div>
          <div class="meta-tags">${meta}</div>
          <div class="skill-chips">${skills || '<span class="muted">无技能标签</span>'}</div>
        </div>
        ${img}
      </div>

      <div class="detail-section">
        <h4>岗位链接</h4>
        <div class="detail-text">${link}</div>
      </div>

      <div class="detail-section">
        <h4>面试进度</h4>
        <div class="interview-grid">
          ${iv('是否已预约面试', rec.interview_scheduled)}
          ${iv('一面是否通过', rec.first_round_passed)}
          ${iv('面试是否已通过', rec.interview_passed)}
        </div>
      </div>

      <div class="detail-section">
        <h4>岗位职责</h4>
        <ol class="detail-list">${resp || '<li class="muted">未识别</li>'}</ol>
      </div>

      <div class="detail-section">
        <h4>任职要求</h4>
        <ol class="detail-list">${reqs || '<li class="muted">未识别</li>'}</ol>
      </div>

      <div class="detail-foot">记录 ID：${rec.id} · 创建时间：${escapeHtml(rec.created_at || '')}</div>
    `;

    $('detailBody').querySelectorAll('img[data-img]').forEach((imgEl) => {
      imgEl.addEventListener('click', () => openLightbox(imgEl.getAttribute('data-img')));
    });
  }

  function openDetail(id) {
    const rec = findRecord(id);
    if (!rec) return;
    state.detailId = id;
    renderDetail(rec);
    switchModule('detail');
  }

  $('backToListBtn').addEventListener('click', () => {
    switchModule('jobs');
    loadJobs();
  });

  $('detailEditBtn').addEventListener('click', () => {
    if (state.detailId) openEdit(state.detailId);
  });

  $('detailDeleteBtn').addEventListener('click', () => {
    if (state.detailId) deleteRecord(state.detailId);
  });

  // ---------- 新增解析（弹窗） ----------
  function openUpload() {
    $('uploadModal').classList.add('show');
  }
  function closeUpload() {
    $('uploadModal').classList.remove('show');
  }
  $('openUploadBtn').addEventListener('click', openUpload);
  $('uploadClose').addEventListener('click', closeUpload);
  $('uploadModal').addEventListener('click', (e) => {
    if (e.target.id === 'uploadModal') closeUpload();
  });

  function renderPreview() {
    const grid = $('previewGrid');
    grid.innerHTML = state.files
      .map(
        (item, idx) => `
      <div class="preview-item">
        <img src="${item.url}" alt="预览 ${idx + 1}" />
        <button class="preview-remove" data-idx="${idx}" title="移除">✕</button>
      </div>`
      )
      .join('');
    grid.querySelectorAll('.preview-remove').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-idx'));
        URL.revokeObjectURL(state.files[idx].url);
        state.files.splice(idx, 1);
        renderPreview();
      });
    });
    const n = state.files.length;
    $('parseBtn').disabled = n === 0;
    $('clearBtn').style.display = n ? '' : 'none';
    $('countHint').textContent = n ? `已选择 ${n} / ${MAX_FILES} 张` : '';
  }

  function addFiles(fileList) {
    const incoming = Array.from(fileList || []);
    for (const f of incoming) {
      if (state.files.length >= MAX_FILES) {
        toast(`最多上传 ${MAX_FILES} 张截图`, true);
        break;
      }
      if (!f.type.startsWith('image/')) {
        toast(`仅支持图片文件：${f.name}`, true);
        continue;
      }
      if (f.size > MAX_SIZE) {
        toast(`图片超过 10MB：${f.name}`, true);
        continue;
      }
      state.files.push({ file: f, url: URL.createObjectURL(f) });
    }
    renderPreview();
  }

  $('dropzone').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (e) => {
    addFiles(e.target.files);
    e.target.value = '';
  });

  ['dragenter', 'dragover'].forEach((ev) =>
    $('dropzone').addEventListener(ev, (e) => {
      e.preventDefault();
      $('dropzone').classList.add('dragover');
    })
  );
  ['dragleave', 'drop'].forEach((ev) =>
    $('dropzone').addEventListener(ev, (e) => {
      e.preventDefault();
      $('dropzone').classList.remove('dragover');
    })
  );
  $('dropzone').addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
  });

  $('clearBtn').addEventListener('click', () => {
    state.files.forEach((f) => URL.revokeObjectURL(f.url));
    state.files = [];
    renderPreview();
  });

  $('parseBtn').addEventListener('click', async () => {
    if (!state.files.length) return;
    const jobUrl = $('jobUrlInput').value.trim();
    if (!jobUrl) {
      toast('请输入这个岗位的跳转链接', true);
      $('jobUrlInput').focus();
      return;
    }
    const formData = new FormData();
    formData.append('job_url', jobUrl);
    state.files.forEach((it) => formData.append('files', it.file, it.file.name));

    $('loading').classList.add('show');
    $('parseBtn').disabled = true;

    try {
      const records = await api('/api/parse', { method: 'POST', body: formData });
      toast(`解析成功，已保存 ${(records || []).length} 条记录`);
      state.files.forEach((f) => URL.revokeObjectURL(f.url));
      state.files = [];
      renderPreview();
      $('jobUrlInput').value = '';
      closeUpload();
      switchModule('jobs');
      loadJobs();
    } catch (err) {
      toast(err.message || '解析失败，请重试', true);
    } finally {
      $('loading').classList.remove('show');
      $('parseBtn').disabled = state.files.length === 0;
    }
  });

  // ---------- 编辑弹窗 ----------
  function fillEditForm(rec) {
    $('ed_job_title').value = rec.job_title || '';
    $('ed_company').value = rec.company || '';
    $('ed_salary_range').value = rec.salary_range || '';
    $('ed_location').value = rec.location || '';
    $('ed_experience_requirement').value = rec.experience_requirement || '';
    $('ed_education_requirement').value = rec.education_requirement || '';
    const yn = (v) => (v === '是' ? '是' : '否');
    $('ed_interview_scheduled').value = yn(rec.interview_scheduled);
    $('ed_first_round_passed').value = yn(rec.first_round_passed);
    $('ed_interview_passed').value = yn(rec.interview_passed);
    $('ed_job_url').value = rec.job_url || '';
    $('ed_skills').value = (rec.skills || []).join('，');
    $('ed_responsibilities').value = (rec.responsibilities || []).join('\n');
    $('ed_requirements').value = (rec.requirements || []).join('\n');
  }

  function openEdit(id) {
    const rec = findRecord(id);
    if (!rec) return;
    state.editingId = id;
    fillEditForm(rec);
    $('editModal').classList.add('show');
  }

  function closeEdit() {
    $('editModal').classList.remove('show');
    state.editingId = null;
  }

  async function saveEdit() {
    const id = state.editingId;
    if (!id) return;
    const splitList = (v, sep) => v.split(sep).map((s) => s.trim()).filter(Boolean);
    const payload = {
      job_title: $('ed_job_title').value.trim(),
      company: $('ed_company').value.trim(),
      salary_range: $('ed_salary_range').value.trim(),
      location: $('ed_location').value.trim(),
      experience_requirement: $('ed_experience_requirement').value.trim(),
      education_requirement: $('ed_education_requirement').value.trim(),
      interview_scheduled: $('ed_interview_scheduled').value.trim(),
      first_round_passed: $('ed_first_round_passed').value.trim(),
      interview_passed: $('ed_interview_passed').value.trim(),
      job_url: $('ed_job_url').value.trim(),
      skills: splitList($('ed_skills').value, /[,，]/),
      responsibilities: splitList($('ed_responsibilities').value, /\n/),
      requirements: splitList($('ed_requirements').value, /\n/),
    };
    const btn = $('editSave');
    btn.disabled = true;
    btn.textContent = '保存中…';
    try {
      await api(`/api/records/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      toast('保存成功');
      closeEdit();
      await loadJobs();
      if (state.currentModule === 'detail') {
        const rec = findRecord(id);
        if (rec) renderDetail(rec);
        else switchModule('jobs');
      }
    } catch (err) {
      toast(err.message || '保存失败', true);
    } finally {
      btn.disabled = false;
      btn.textContent = '保存';
    }
  }

  $('editClose').addEventListener('click', closeEdit);
  $('editCancel').addEventListener('click', closeEdit);
  $('editSave').addEventListener('click', saveEdit);
  $('editModal').addEventListener('click', (e) => {
    if (e.target.id === 'editModal') closeEdit();
  });

  // ---------- 删除 ----------
  async function deleteRecord(id) {
    if (!confirm('确定删除这条记录吗？')) return;
    try {
      await api(`/api/records/${id}`, { method: 'DELETE' });
      toast('已删除');
      await loadJobs();
      if (state.currentModule === 'detail') switchModule('jobs');
    } catch (err) {
      toast(err.message || '删除失败', true);
    }
  }

  // ---------- 能力画像 ----------
  const profileState = {
    abilities: [],
    pickedJobs: [],
    recommendations: [],
    catalog: [],
  };

  function setProfileLoading(on, text) {
    if (text) $('profileLoadingText').textContent = text;
    $('profileLoading').classList.toggle('show', !!on);
  }

  async function loadJobCatalog() {
    if (profileState.catalog.length) return;
    try {
      profileState.catalog = (await api('/api/interview/jobs')) || [];
    } catch (e) {
      profileState.catalog = [];
    }
  }

  function updatePickHint() {
    const n = $('jobPickGrid').querySelectorAll('input[type=checkbox]:checked').length;
    $('pickHint').textContent = n ? `已选 ${n} / 3 个岗位` : '请选择 1-3 个目标岗位';
  }

  function renderJobPick() {
    const grid = $('jobPickGrid');
    if (!profileState.catalog.length) {
      grid.innerHTML = '<span class="muted">岗位目录加载失败</span>';
      return;
    }
    grid.innerHTML = profileState.catalog
      .map((j) => {
        const checked = profileState.pickedJobs.includes(j.id);
        return `
        <label class="job-pick-item ${checked ? 'picked' : ''}">
          <input type="checkbox" value="${j.id}" ${checked ? 'checked' : ''} />
          <span class="jp-name">${escapeHtml(j.name)}</span>
        </label>`;
      })
      .join('');
    grid.querySelectorAll('input[type=checkbox]').forEach((cb) => {
      cb.addEventListener('change', () => {
        cb.closest('.job-pick-item').classList.toggle('picked', cb.checked);
        updatePickHint();
      });
    });
    updatePickHint();
  }

  function renderProfile() {
    const tags = $('abilityTags');
    $('abilitySub').textContent = profileState.abilities.length
      ? `共识别 ${profileState.abilities.length} 项能力（已持久化保存）`
      : '还没有识别到能力，先上传简历或输入自我介绍';
    tags.innerHTML = profileState.abilities.length
      ? profileState.abilities.map((a) => `<span class="skill-chip">${escapeHtml(a.name)}</span>`).join('')
      : '<span class="muted">暂无能力</span>';

    renderJobPick();

    const list = $('recList');
    if (!profileState.recommendations.length) {
      list.innerHTML = '<div class="empty">还没有推荐方向，先选择目标岗位并保存，再点击「生成推荐方向」</div>';
      return;
    }
    $('recSub').textContent = `共 ${profileState.recommendations.length} 个推荐方向（按覆盖率排序）`;
    list.innerHTML = profileState.recommendations
      .map((r) => {
        const rate = Math.max(0, Math.min(100, Number(r.coverage_rate) || 0));
        const badge =
          r.source === 'user_pick'
            ? '<span class="rec-badge pick">用户自选</span>'
            : '<span class="rec-badge">系统推荐</span>';
        const meta =
          r.matched != null && r.required != null
            ? `<div class="rec-meta">命中 ${r.matched} / ${r.required} 项要求</div>`
            : '';
        return `
        <div class="rec-item">
          <div class="rec-top">
            <span class="rec-name">${escapeHtml(r.job_name)}</span>
            ${badge}
            <span class="rec-rate">${rate}%</span>
          </div>
          <div class="rec-bar"><div class="rec-bar-fill" style="width:${Math.max(2, rate)}%"></div></div>
          ${meta}
        </div>`;
      })
      .join('');
  }

  async function loadProfile() {
    setProfileLoading(true, '加载画像…');
    try {
      await loadJobCatalog();
      const prof = await api('/api/interview/profile');
      profileState.abilities = prof.abilities || [];
      profileState.pickedJobs = prof.picked_jobs || [];
      profileState.recommendations = prof.recommendations || [];
      renderProfile();
    } catch (err) {
      toast(err.message || '加载失败', true);
    } finally {
      setProfileLoading(false);
    }
  }

  /** 新增能力后：弹窗询问是否立即更新推荐方向 */
  async function maybeUpdateRecommend() {
    if (!profileState.pickedJobs.length) {
      toast('提示：请先在下方选择并保存目标岗位，才能生成推荐方向');
      return;
    }
    const yes = confirm('检测到你的能力已更新，是否根据最新能力重新生成推荐方向？');
    if (!yes) return;
    setProfileLoading(true, '正在根据最新能力更新推荐方向…');
    try {
      const d = await api('/api/interview/recommend', { method: 'POST' });
      if (d.warning) toast(d.warning);
      else toast(`推荐方向已更新（${d.count} 个）`);
      await loadProfile();
    } catch (err) {
      toast(err.message || '更新推荐方向失败', true);
    } finally {
      setProfileLoading(false);
    }
  }

  $('resumeUploadBtn').addEventListener('click', () => $('resumeFile').click());
  $('resumeFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    $('resumeHint').textContent = `正在解析：${f.name}`;
    setProfileLoading(true, 'AI 正在解析简历，请稍候（约 5-15 秒）…');
    let ok = false;
    try {
      const fd = new FormData();
      fd.append('file', f);
      const d = await api('/api/interview/resume', { method: 'POST', body: fd });
      toast(`简历解析完成，识别到 ${d.count} 项能力`);
      $('resumeHint').textContent = `上次解析：${f.name}（${d.count} 项能力）`;
      await loadProfile();
      ok = true;
    } catch (err) {
      toast(err.message || '简历解析失败', true);
      $('resumeHint').textContent = '解析失败，可换文件重试';
    } finally {
      setProfileLoading(false);
    }
    if (ok) await maybeUpdateRecommend();
  });

  $('analyzeDescBtn').addEventListener('click', async () => {
    const desc = $('abilityDesc').value.trim();
    if (!desc) {
      toast('请输入一段自我介绍', true);
      $('abilityDesc').focus();
      return;
    }
    setProfileLoading(true, 'AI 正在分析描述，请稍候…');
    let ok = false;
    try {
      const d = await api('/api/interview/ability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: desc }),
      });
      toast(`本轮识别到 ${d.count} 项能力`);
      $('abilityDesc').value = '';
      await loadProfile();
      ok = true;
    } catch (err) {
      toast(err.message || '分析失败', true);
    } finally {
      setProfileLoading(false);
    }
    if (ok) await maybeUpdateRecommend();
  });

  $('savePickBtn').addEventListener('click', async () => {
    const ids = Array.from($('jobPickGrid').querySelectorAll('input[type=checkbox]:checked')).map((cb) =>
      Number(cb.value)
    );
    if (!ids.length || ids.length > 3) {
      toast('请选择 1-3 个目标岗位', true);
      return;
    }
    setProfileLoading(true, '保存目标岗位并生成推荐方向…');
    try {
      await api('/api/interview/pick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ job_ids: ids }),
      });
      // 保存成功后自动重新生成推荐方向
      try {
        const d = await api('/api/interview/recommend', { method: 'POST' });
        if (d.warning) toast(d.warning);
        else toast(`目标岗位已保存，已生成 ${d.count} 个推荐方向`);
      } catch (e2) {
        toast(`目标岗位已保存，但生成推荐失败：${e2.message || ''}`, true);
      }
      await loadProfile();
    } catch (err) {
      toast(err.message || '保存失败', true);
    } finally {
      setProfileLoading(false);
    }
  });

  $('genRecBtn').addEventListener('click', async () => {
    setProfileLoading(true, '正在计算覆盖率并生成推荐…');
    try {
      const d = await api('/api/interview/recommend', { method: 'POST' });
      if (d.warning) toast(d.warning);
      else toast(`已生成 ${d.count} 个推荐方向`);
      await loadProfile();
    } catch (err) {
      toast(err.message || '生成失败', true);
    } finally {
      setProfileLoading(false);
    }
  });

  // ---------- 生成简历与优化（聊天） ----------
  const md = window.markdownit
    ? window.markdownit({ html: false, breaks: true, linkify: true })
    : null;

  function renderMarkdown(el, text) {
    if (!el) return;
    if (md) {
      el.innerHTML = md.render(text || '');
    } else {
      el.textContent = text || '';
    }
  }

  const resumeChat = {
    conversationId: '',
    pendingFile: null,
    sending: false,
  };

  function resumeChatScroll() {
    const body = $('resumeChatBody');
    if (body) body.scrollTop = body.scrollHeight;
  }

  function resumeChatAddUser(text) {
    const body = $('resumeChatBody');
    const welcome = body.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    const row = document.createElement('div');
    row.className = 'msg-row user';
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.textContent = text;
    row.appendChild(bubble);
    body.appendChild(row);
    resumeChatScroll();
  }

  function resumeChatAddAi() {
    const body = $('resumeChatBody');
    const welcome = body.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    const row = document.createElement('div');
    row.className = 'msg-row ai';
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble md';
    const textSpan = document.createElement('div');
    textSpan.className = 'md-body';
    const typing = document.createElement('span');
    typing.className = 'typing';
    typing.textContent = '▍';
    bubble.appendChild(textSpan);
    bubble.appendChild(typing);
    row.appendChild(bubble);
    body.appendChild(row);
    resumeChatScroll();
    return { row, textSpan, typing };
  }

  $('resumeChatUploadBtn').addEventListener('click', () => $('resumeFileInput').click());
  $('resumeFileInput').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    $('resumeChatStatus').textContent = '上传中…';
    try {
      const fd = new FormData();
      fd.append('file', f);
      const d = await api('/api/resume-gen/upload', { method: 'POST', body: fd });
      resumeChat.pendingFile = { file_id: d.file_id, name: d.name || f.name };
      $('resumeFileChipName').textContent = '📎 ' + resumeChat.pendingFile.name;
      $('resumeFileChip').style.display = '';
      $('resumeChatStatus').textContent = '文件已上传，输入要求后点击发送';
    } catch (err) {
      toast(err.message || '上传失败', true);
      $('resumeChatStatus').textContent = '';
    }
  });

  $('resumeFileChipRemove').addEventListener('click', () => {
    resumeChat.pendingFile = null;
    $('resumeFileChip').style.display = 'none';
    $('resumeChatStatus').textContent = '';
  });

  async function resumeChatSend() {
    if (resumeChat.sending) return;
    const input = $('resumeChatInput');
    const text = input.value.trim();
    if (!text) {
      toast('请输入内容', true);
      input.focus();
      return;
    }
    const file = resumeChat.pendingFile;
    const targetRoleEl = $('resumeTargetRole');
    const targetRole = (targetRoleEl ? targetRoleEl.value : '').trim();
    if (file && !targetRole) {
      toast('优化简历请先填写目标岗位，例如：NLP 算法工程师', true);
      if (targetRoleEl) targetRoleEl.focus();
      return;
    }
    const query = targetRole ? ('目标岗位：' + targetRole + '\n' + text) : text;

    resumeChat.sending = true;
    $('resumeSendBtn').disabled = true;
    $('resumeChatStatus').textContent = '生成中，请稍候…';
    input.value = '';
    resumeChat.pendingFile = null;
    $('resumeFileChip').style.display = 'none';

    resumeChatAddUser(
      (targetRole ? '目标岗位：' + targetRole + '\n' : '')
      + text
      + (file ? '\n（附带简历文件：' + file.name + '）' : '')
    );
    const ai = resumeChatAddAi();
    let acc = '';

    try {
      const resp = await fetch('/api/resume-gen/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: query,
          conversation_id: resumeChat.conversationId || '',
          file_ids: file ? [file.file_id] : [],
        }),
      });
      if (!resp.ok || !resp.body) {
        let msg = '请求失败(' + resp.status + ')';
        try {
          const j = await resp.json();
          msg = j.message || msg;
        } catch (e) {
          /* ignore */
        }
        throw new Error(msg);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const p = line.slice(5).trim();
          if (!p) continue;
          let evt;
          try {
            evt = JSON.parse(p);
          } catch (e) {
            continue;
          }
          const ev = evt.event;
          const data = evt.data || {};
          if (ev === 'workflow_started' && evt.conversation_id) {
            resumeChat.conversationId = evt.conversation_id;
          }
          if (ev === 'message') {
            acc += evt.answer || '';
            renderMarkdown(ai.textSpan, acc);
            resumeChatScroll();
          } else if (ev === 'error') {
            acc += '\n[错误] ' + (evt.message || '');
            renderMarkdown(ai.textSpan, acc);
          } else if (ev === 'workflow_finished') {
            if (data.status && data.status !== 'succeeded') {
              let msg = data.error || '工作流执行失败';
              if (/Unstructured API URL is not configured for DOC/i.test(msg)) {
                msg = '旧版 .doc 文件无法解析，请另存为 .docx 后重试';
              }
              acc += (acc ? '\n\n---\n' : '') + '**生成失败**：' + msg;
              renderMarkdown(ai.textSpan, acc);
              toast('生成失败：' + msg, true);
            }
          }
        }
      }
      if (!acc) {
        renderMarkdown(ai.textSpan, '（无输出，请重试或换个描述方式）');
      }
    } catch (err) {
      renderMarkdown(ai.textSpan, '请求失败：' + (err.message || ''));
    } finally {
      if (ai.typing) ai.typing.remove();
      resumeChat.sending = false;
      $('resumeSendBtn').disabled = false;
      $('resumeChatStatus').textContent = '';
      resumeChatScroll();
    }
  }

  $('resumeSendBtn').addEventListener('click', resumeChatSend);
  $('resumeChatInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      resumeChatSend();
    }
  });

  // ---------- 题库练习（聊天） ----------
  const examChat = {
    conversationId: '',
    sending: false,
    targetRole: '',
    progress: '',
    pendingFile: null,
  };

  // 从「制定学习计划」进入的计划练习状态
  const examPlanPractice = {
    active: false,
    completed: false,
    planId: null,
    planDay: 0,
    jobName: '',
    topic: '',
    question: '',
    reference: '',
    source: '',
    qid: '',
    questions: [],
    total: 0,
    doneCount: 0,
    currentSeq: 0,
    current: null,
    dayCompleted: false,
    studyNote: '',
    practiceTask: '',
    totalDays: 0,
  };

  function examChatScroll() {
    const body = $('examChatBody');
    if (body) body.scrollTop = body.scrollHeight;
  }

  function examChatAddUser(text) {
    const body = $('examChatBody');
    const welcome = body.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    const row = document.createElement('div');
    row.className = 'msg-row user';
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.textContent = text;
    row.appendChild(bubble);
    body.appendChild(row);
    examChatScroll();
  }

  function examChatAddAi() {
    const body = $('examChatBody');
    const welcome = body.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    const row = document.createElement('div');
    row.className = 'msg-row ai';
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble md';
    const textSpan = document.createElement('div');
    textSpan.className = 'md-body';
    const typing = document.createElement('span');
    typing.className = 'typing';
    typing.textContent = '▍';
    bubble.appendChild(textSpan);
    bubble.appendChild(typing);
    row.appendChild(bubble);
    body.appendChild(row);
    examChatScroll();
    return { row, textSpan, typing };
  }

  function examRememberContext(text) {
    let m = text.match(/目标岗位\s*[:：]\s*([^\n]+)/);
    if (m) examChat.targetRole = m[1].trim();
    m = text.match(/学习进度\s*[:：]\s*([^\n]+)/);
    if (m) examChat.progress = m[1].trim();
  }

  // 作答时自动补回目标岗位/学习进度，避免工作流解析成「通用岗位」
  function examCompose(text) {
    const hasRole = /目标岗位\s*[:：]/.test(text);
    const hasProgress = /学习进度\s*[:：]/.test(text);
    let prefix = '';
    if (!hasRole && examChat.targetRole) prefix += '目标岗位：' + examChat.targetRole + '\n';
    if (!hasProgress && examChat.progress) prefix += '学习进度：' + examChat.progress + '\n';
    return prefix + text;
  }

  $('examUploadBtn').addEventListener('click', () => $('examFileInput').click());
  $('examFileInput').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    $('examChatStatus').textContent = '上传中…';
    try {
      const fd = new FormData();
      fd.append('file', f);
      const d = await api('/api/exam/upload', { method: 'POST', body: fd });
      examChat.pendingFile = { file_id: d.file_id, name: d.name || f.name };
      $('examFileChipName').textContent = '📎 ' + examChat.pendingFile.name;
      $('examFileChip').style.display = '';
      $('examChatStatus').textContent = '文件已上传，输入要求后点击发送';
    } catch (err) {
      toast(err.message || '上传失败', true);
      $('examChatStatus').textContent = '';
    }
  });

  $('examFileChipRemove').addEventListener('click', () => {
    examChat.pendingFile = null;
    $('examFileChip').style.display = 'none';
    $('examChatStatus').textContent = '';
  });

  async function examChatSend() {
    if (examChat.sending) return;
    const input = $('examChatInput');
    const raw = input.value.trim();
    if (!raw) {
      toast('请输入内容', true);
      input.focus();
      return;
    }
    let text;
    let planPayload = {};
    if (examPlanPractice.active) {
      text = '目标岗位：' + (examPlanPractice.jobName || '通用岗位')
        + '\n学习进度：第' + examPlanPractice.planDay + '天 ' + (examPlanPractice.topic || '')
        + '\n用户作答：' + raw;
      planPayload = {
        practice_question: examPlanPractice.question,
        practice_reference: examPlanPractice.reference,
        practice_source: String(examPlanPractice.source || 'plan'),
        practice_qid: String(examPlanPractice.qid || ''),
      };
    } else {
      examRememberContext(raw);
      text = examCompose(raw);
    }
    const file = examChat.pendingFile;
    examChat.pendingFile = null;
    $('examFileChip').style.display = 'none';

    examChat.sending = true;
    $('examSendBtn').disabled = true;
    $('examChatStatus').textContent = 'AI 正在生成，约 1 分钟…';
    input.value = '';

    examChatAddUser(raw + (file ? '\n（附带文件：' + file.name + '）' : ''));
    const ai = examChatAddAi();
    let acc = '';

    try {
      const resp = await fetch('/api/exam/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: text,
          conversation_id: examChat.conversationId || '',
          file_ids: file ? [file.file_id] : [],
          ...planPayload,
        }),
      });
      if (!resp.ok || !resp.body) {
        let msg = '请求失败(' + resp.status + ')';
        try {
          const j = await resp.json();
          msg = j.message || msg;
        } catch (e) {
          /* ignore */
        }
        throw new Error(msg);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const p = line.slice(5).trim();
          if (!p) continue;
          let evt;
          try {
            evt = JSON.parse(p);
          } catch (e) {
            continue;
          }
          const ev = evt.event;
          const data = evt.data || {};
          if (evt.conversation_id) examChat.conversationId = evt.conversation_id;
          if (ev === 'message') {
            acc += evt.answer || '';
            renderMarkdown(ai.textSpan, acc);
            examChatScroll();
          } else if (ev === 'error') {
            acc += '\n[错误] ' + (evt.message || '');
            renderMarkdown(ai.textSpan, acc);
          } else if (ev === 'workflow_finished') {
            const out = data.outputs || {};
            if (!acc && out.answer) {
              acc = out.answer;
              renderMarkdown(ai.textSpan, acc);
            }
            if (data.status && data.status !== 'succeeded' && data.error && !acc) {
              acc = '生成失败：' + data.error;
              renderMarkdown(ai.textSpan, acc);
            }
          }
        }
      }
      // 计划练习：批改成功后只标记当前题；当天全部题目完成才标记当天完成
      if (examPlanPractice.active && !examPlanPractice.completed && acc.indexOf('作答批改') >= 0) {
        examPlanPractice.completed = true;
        try {
          const res = await api('/api/study-plan/days/' + examPlanPractice.planId + '/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ completed: true, question_seq: examPlanPractice.currentSeq }),
          });
          const cur = (examPlanPractice.questions || []).find(
            (x) => Number(x.seq) === Number(examPlanPractice.currentSeq)
          );
          if (cur) cur.is_completed = true;
          examPlanPractice.doneCount = Number(res.completed_count || 0);
          examPlanPractice.total = Number(res.total || examPlanPractice.total || 0);
          examPlanPractice.dayCompleted = !!res.day_completed;
          renderExamTodayCard();
          const nextBtn = $('examPlanNextBtn');

          if (res.day_completed) {
            if (nextBtn) nextBtn.style.display = 'none';
            if ($('examPlanBannerText')) {
              $('examPlanBannerText').textContent = '📅 计划练习 · Day ' + examPlanPractice.planDay
                + ' · 已完成 ' + examPlanPractice.total + '/' + examPlanPractice.total + ' 题';
            }
            toast('Day ' + examPlanPractice.planDay + ' 的 ' + examPlanPractice.total + ' 道题已全部完成');
            const doneAi = examChatAddAi();
            if (doneAi.typing) doneAi.typing.remove();
            renderMarkdown(doneAi.textSpan, '### ✅ 本日学习计划已完成\n\n'
              + examPlanPractice.total + ' 道题已全部完成，状态已自动回写。点击顶部「返回学习计划」查看进度。');
            examChatScroll();
          } else {
            if (nextBtn) nextBtn.style.display = '';
            if ($('examPlanBannerText')) {
              $('examPlanBannerText').textContent = '📅 计划练习 · Day ' + examPlanPractice.planDay
                + ' · 已完成 ' + examPlanPractice.doneCount + '/' + examPlanPractice.total + ' 题，点击「下一题」继续';
            }
            toast('本题已完成，点击「下一题」继续');
          }
          loadStudyDays();
        } catch (e) {
          /* ignore */
        }
      }
      if (!acc) {
        renderMarkdown(ai.textSpan, '（无输出，请重试或换个描述方式）');
      }
    } catch (err) {
      renderMarkdown(ai.textSpan, '请求失败：' + (err.message || ''));
    } finally {
      if (ai.typing) ai.typing.remove();
      examChat.sending = false;
      $('examSendBtn').disabled = false;
      $('examChatStatus').textContent = '';
      examChatScroll();
    }
  }

  $('examSendBtn').addEventListener('click', examChatSend);
  $('examChatInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      examChatSend();
    }
  });

  // ---------- 制定学习计划（聊天） ----------
  const studyChat = {
    conversationId: '',
    sending: false,
    selection: '',
  };

  function studyChatScroll() {
    const body = $('studyChatBody');
    if (body) body.scrollTop = body.scrollHeight;
  }

  function studyChatAddUser(text) {
    const body = $('studyChatBody');
    const welcome = body.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    const row = document.createElement('div');
    row.className = 'msg-row user';
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.textContent = text;
    row.appendChild(bubble);
    body.appendChild(row);
    studyChatScroll();
  }

  function studyChatAddAi() {
    const body = $('studyChatBody');
    const welcome = body.querySelector('.chat-welcome');
    if (welcome) welcome.remove();
    const row = document.createElement('div');
    row.className = 'msg-row ai';
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble md';
    const textSpan = document.createElement('div');
    textSpan.className = 'md-body';
    const typing = document.createElement('span');
    typing.className = 'typing';
    typing.textContent = '▍';
    bubble.appendChild(textSpan);
    bubble.appendChild(typing);
    row.appendChild(bubble);
    body.appendChild(row);
    studyChatScroll();
    return { row, textSpan, typing };
  }

  function studyIsSelectionText(text) {
    const s = String(text || '').trim();
    if (!s) return false;
    if (/^\d+$/.test(s)) return true;
    if (/^[一-龥A-Za-z0-9+/#. -]{1,30}$/.test(s)
        && !/(计划|练习|开始|作答|回答|问题|制定|生成|查看)/.test(s)) {
      return true;
    }
    return false;
  }

  function studyRememberSelection(raw) {
    const s = String(raw || '').trim();
    const m = s.match(/^(\d+)\s*(.*)$/);
    if (m && (!m[2] || /^(开始|制定|生成|我要|我的|查看|练习|面试)/.test(m[2]))) {
      studyChat.selection = m[1];
      return;
    }
    if (studyIsSelectionText(s)) studyChat.selection = s;
  }

  // “5 制定学习计划”在工作流里容易被分到“看岗位”分支；统一归一化成只发“5”
  function studyNormalizePlan(text) {
    const m = String(text || '').trim().match(/^(\S+)\s+(.*)$/);
    if (m && /(计划|制定|生成)/.test(m[2])
        && (studyIsSelectionText(m[1]) || /^\d+$/.test(m[1]))) {
      return m[1];
    }
    return String(text || '').trim();
  }

  function studyCompose(raw) {
    let s = String(raw || '').trim();
    if (!s) return s;
    if (!(studyIsSelectionText(s) || /^\d+\s+/.test(s))) {
      if (studyChat.selection && !s.startsWith(studyChat.selection)) {
        s = studyChat.selection + ' ' + s;
      }
    }
    return studyNormalizePlan(s);
  }

  async function studyChatSend(forcedText) {
    if (studyChat.sending) return;
    const input = $('studyChatInput');
    const raw = (forcedText != null ? String(forcedText) : input.value).trim();
    if (!raw) {
      toast('请输入内容', true);
      input.focus();
      return;
    }
    const text = studyCompose(raw);
    studyRememberSelection(raw);

    studyChat.sending = true;
    $('studySendBtn').disabled = true;
    $('studyChatStatus').textContent = 'AI 正在思考…';
    if (forcedText == null) input.value = '';

    studyChatAddUser(raw);
    const ai = studyChatAddAi();
    let acc = '';

    try {
      const resp = await fetch('/api/study-plan/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: text,
          conversation_id: studyChat.conversationId || '',
        }),
      });
      if (!resp.ok || !resp.body) {
        let msg = '请求失败(' + resp.status + ')';
        try {
          const j = await resp.json();
          msg = j.message || msg;
        } catch (e) {
          /* ignore */
        }
        throw new Error(msg);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const p = line.slice(5).trim();
          if (!p) continue;
          let evt;
          try {
            evt = JSON.parse(p);
          } catch (e) {
            continue;
          }
          const ev = evt.event;
          const data = evt.data || {};
          if (evt.conversation_id) studyChat.conversationId = evt.conversation_id;
          if (ev === 'message') {
            acc += evt.answer || '';
            renderMarkdown(ai.textSpan, acc);
            studyChatScroll();
          } else if (ev === 'error') {
            acc += '\n[错误] ' + (evt.message || '');
            renderMarkdown(ai.textSpan, acc);
          } else if (ev === 'workflow_finished') {
            const out = data.outputs || {};
            if (!acc && out.answer) {
              acc = out.answer;
              renderMarkdown(ai.textSpan, acc);
            }
            if (data.status && data.status !== 'succeeded' && data.error && !acc) {
              acc = '生成失败：' + data.error;
              renderMarkdown(ai.textSpan, acc);
            }
          }
        }
      }
      if (!acc) {
        renderMarkdown(ai.textSpan, '（无输出，请重试或换个描述方式）');
      }
    } catch (err) {
      renderMarkdown(ai.textSpan, '请求失败：' + (err.message || ''));
    } finally {
      if (ai.typing) ai.typing.remove();
      studyChat.sending = false;
      $('studySendBtn').disabled = false;
      $('studyChatStatus').textContent = '';
      studyChatScroll();
      loadStudyDays();
    }
  }

  // ---------- 7 天学习计划列表 / 计划练习 ----------
  const studyPlanState = { loading: false, jobs: [], selectedJobId: null };

  async function loadStudyDays() {
    if (studyPlanState.loading) return;
    studyPlanState.loading = true;
    try {
      const d = await api('/api/study-plan/days');
      renderStudyDays(d || {});
    } catch (err) {
      const list = $('studyDaysList');
      if (list) {
        list.innerHTML = '<div class="empty">' + escapeHtml(err.message || '加载失败') + '</div>';
      }
    } finally {
      studyPlanState.loading = false;
    }
  }

  function renderStudyDays(data) {
    const jobs = data.jobs || [];
    studyPlanState.jobs = jobs;
    const sub = $('studyDaysSub');
    if (sub) {
      sub.textContent = jobs.length
        ? '共 ' + jobs.length + ' 个岗位；选择岗位查看该岗位的 7 天计划'
        : '生成计划后，这里会按岗位展示每天的主题与完成状态';
    }
    const tabs = $('studyJobTabs');
    if (tabs) {
      tabs.style.display = jobs.length ? '' : 'none';
      tabs.innerHTML = jobs.map((job) => {
        const items = job.items || [];
        const done = items.filter((it) => !!it.is_completed).length;
        const active = String(job.job_id) === String(studyPlanState.selectedJobId);
        return '<button class="study-job-tab' + (active ? ' active' : '') + '" data-job-id="' + job.job_id + '">'
          + escapeHtml(job.job_name || ('岗位 ' + job.job_id))
          + '<small>' + done + '/' + items.length + '</small></button>';
      }).join('');
      tabs.querySelectorAll('.study-job-tab').forEach((btn) => {
        btn.addEventListener('click', () => {
          studyPlanState.selectedJobId = Number(btn.getAttribute('data-job-id'));
          renderStudyDays({ jobs: studyPlanState.jobs });
        });
      });
    }

    const list = $('studyDaysList');
    if (!list) return;
    if (!jobs.length) {
      list.innerHTML = '<div class="empty">还没有学习计划，先在上方生成一份 7 天计划</div>';
      return;
    }
    let job = jobs.find((j) => String(j.job_id) === String(studyPlanState.selectedJobId));
    if (!job) {
      job = jobs[0];
      studyPlanState.selectedJobId = job.job_id;
      if (tabs) {
        tabs.querySelectorAll('.study-job-tab').forEach((btn) => {
          btn.classList.toggle('active', String(btn.getAttribute('data-job-id')) === String(job.job_id));
        });
      }
    }
    const items = job.items || [];
    const done = items.filter((it) => !!it.is_completed).length;
    const meta = '<div class="study-selected-meta">' + escapeHtml(job.job_name || '')
      + ' · 生成时间 ' + escapeHtml(job.generated_at || '-')
      + ' · 已完成 ' + done + '/' + items.length + '</div>';
    const rows = items.map((it) => {
      const isDone = !!it.is_completed;
      const qTotal = Number(it.questions_total || 1);
      const qDone = Number(it.questions_done || 0);
      const btnLabel = isDone ? '再练一次' : (qDone > 0 ? '继续练习' : '开启今日练习');
      const task = String(it.practice_task || '').replace(/^完成题目：/, '');
      return '<div class="study-day-row">'
        + '<div class="study-day-no">Day ' + it.plan_day + '</div>'
        + '<div class="study-day-main">'
        + '<div class="study-day-topic">' + escapeHtml(it.study_topic || '') + '</div>'
        + '<div class="study-day-task">' + escapeHtml(task || '（暂无练习）') + '</div>'
        + '<div class="study-day-count">共 ' + qTotal + ' 题 · 已完成 ' + qDone + '</div>'
        + '</div>'
        + '<div class="study-day-status' + (isDone ? ' done' : '') + '">' + (isDone ? '已完成' : '待完成') + '</div>'
        + '<button class="btn" data-plan-id="' + it.id + '">' + btnLabel + '</button>'
        + '</div>';
    }).join('');
    list.innerHTML = meta + rows;
    list.querySelectorAll('button[data-plan-id]').forEach((btn) => {
      btn.addEventListener('click', () => startStudyPractice(Number(btn.getAttribute('data-plan-id'))));
    });
  }

  // 今日学习计划卡片：展示当前计划练习当天的岗位 / 主题 / 学习目标 / 任务 / 题目进度
  function renderExamTodayCard() {
    const card = $('examTodayCard');
    if (!card) return;
    if (!examPlanPractice.active) {
      card.style.display = 'none';
      return;
    }
    const p = examPlanPractice;
    const total = Number(p.total || 0);
    const done = Number(p.doneCount || 0);
    const totalDays = Number(p.totalDays || 0);
    if ($('examTodayJob')) $('examTodayJob').textContent = p.jobName || '通用岗位';
    if ($('examTodayTopic')) $('examTodayTopic').textContent = p.topic || '今日练习';
    if ($('examTodayDay')) {
      $('examTodayDay').textContent = 'Day ' + p.planDay
        + (totalDays > 1 ? ' / 共 ' + totalDays + ' 天' : '');
    }
    const note = String(p.studyNote || '').trim();
    const task = String(p.practiceTask || '').replace(/^完成题目：/, '').trim();
    const noteEl = $('examTodayNote');
    if (noteEl) {
      noteEl.textContent = note || '暂无学习目标';
      noteEl.title = note;
    }
    const taskEl = $('examTodayTask');
    if (taskEl) {
      taskEl.textContent = task || '暂无今日任务';
      taskEl.title = task;
    }
    if ($('examTodayProgressText')) {
      $('examTodayProgressText').textContent = '今日题目：已完成 ' + done + ' / ' + total + ' 题';
    }
    if ($('examTodayBar')) {
      const pct = total ? Math.round((done / total) * 100) : 0;
      $('examTodayBar').style.width = pct + '%';
    }
    const statusEl = $('examTodayStatus');
    if (statusEl) {
      let label = '待开始';
      let cls = '';
      if (p.dayCompleted || (total > 0 && done >= total)) {
        label = '已完成';
        cls = ' done';
      } else if (done > 0) {
        label = '进行中';
        cls = ' doing';
      }
      statusEl.textContent = label;
      statusEl.className = 'exam-today-status' + cls;
    }
    card.style.display = '';
  }

  function setExamPlanBanner(q) {
    const text = $('examPlanBannerText');
    const banner = $('examPlanBanner');
    const next = $('examPlanNextBtn');
    if (text) {
      text.textContent = '📅 计划练习 · Day ' + examPlanPractice.planDay
        + ' · 第 ' + (q ? q.seq : 0) + '/' + examPlanPractice.total + ' 题'
        + ' · 已完成 ' + examPlanPractice.doneCount + '/' + examPlanPractice.total + ' 题';
    }
    if (banner) banner.style.display = '';
    if (next) {
      const has = !!q && !!q.is_completed
        && (examPlanPractice.questions || []).some((x) => !x.is_completed);
      next.style.display = has ? '' : 'none';
    }
  }

  function loadExamPlanQuestion(q) {
    if (!q) return;
    examPlanPractice.current = q;
    examPlanPractice.currentSeq = Number(q.seq || 0);
    examPlanPractice.completed = false;
    examPlanPractice.question = q.question || '';
    examPlanPractice.reference = q.reference || '';
    examPlanPractice.source = q.source || 'plan';
    examPlanPractice.qid = q.qid || 0;
    const ai = examChatAddAi();
    if (ai.typing) ai.typing.remove();
    renderMarkdown(ai.textSpan, '### 第 ' + q.seq + ' / ' + examPlanPractice.total + ' 题\n\n'
      + '**题目**：' + (q.question || '') + '\n\n请直接输入你的作答。');
    examChatScroll();
    setExamPlanBanner(q);
    const input = $('examChatInput');
    if (input) {
      input.value = '';
      input.placeholder = '输入第 ' + q.seq + ' 题的作答…';
      input.focus();
    }
  }

  async function startStudyPractice(planId) {
    try {
      const d = await api('/api/study-plan/days/' + planId + '/practice');
      const qs = d.questions || [];
      if (!qs.length) {
        toast('本日暂无题目', true);
        return;
      }
      const first = qs.find((q) => !q.is_completed) || qs[0];
      examPlanPractice.active = true;
      examPlanPractice.completed = false;
      examPlanPractice.planId = d.plan_id;
      examPlanPractice.planDay = d.plan_day;
      examPlanPractice.jobName = d.job_name || '';
      examPlanPractice.topic = d.topic || '';
      examPlanPractice.studyNote = d.study_note || '';
      examPlanPractice.practiceTask = d.practice_task || '';
      examPlanPractice.totalDays = Number(d.total_days || 0);
      examPlanPractice.questions = qs;
      examPlanPractice.total = Number(d.total || qs.length);
      examPlanPractice.doneCount = Number(d.completed_count || 0);
      examPlanPractice.dayCompleted = !!d.day_completed;
      examPlanPractice.currentSeq = Number(first.seq || 1);
      examPlanPractice.current = first;
      examPlanPractice.question = first.question || '';
      examPlanPractice.reference = first.reference || '';
      examPlanPractice.source = first.source || d.source || 'plan';
      examPlanPractice.qid = first.qid || d.qid || 0;

      examChat.pendingFile = null;
      if ($('examFileChip')) $('examFileChip').style.display = 'none';
      if ($('examUploadBtn')) $('examUploadBtn').style.display = 'none';

      switchModule('exam');
      renderExamTodayCard();
      examChat.conversationId = '';
      const body = $('examChatBody');
      body.innerHTML = '';
      const ai = examChatAddAi();
      if (ai.typing) ai.typing.remove();
      renderMarkdown(ai.textSpan, '### 📅 计划练习 · Day ' + d.plan_day + '\n\n'
        + '**主题**：' + (d.topic || '') + '\n\n'
        + '**本日共 ' + examPlanPractice.total + ' 道题，当前第 ' + first.seq + ' 题**\n\n'
        + '**题目**：' + (first.question || '') + '\n\n'
        + '---\n请直接输入你的作答，发送后我会批改；完成本题后可继续下一题。');
      examChatScroll();
      setExamPlanBanner(first);
      const input = $('examChatInput');
      if (input) {
        input.value = '';
        input.placeholder = '输入第 ' + first.seq + ' 题的作答…';
        input.focus();
      }
      toast('已进入 Day ' + d.plan_day + ' 计划练习（共 ' + examPlanPractice.total + ' 题）');
    } catch (err) {
      toast(err.message || '获取练习题失败', true);
    }
  }

  $('examPlanNextBtn').addEventListener('click', () => {
    const qs = examPlanPractice.questions || [];
    const next = qs.find((x) => !x.is_completed);
    if (!next) {
      if ($('examPlanNextBtn')) $('examPlanNextBtn').style.display = 'none';
      toast('本日题目已全部完成');
      return;
    }
    loadExamPlanQuestion(next);
  });

  $('studyDaysRefreshBtn').addEventListener('click', loadStudyDays);
  $('examPlanExitBtn').addEventListener('click', () => {
    examPlanPractice.active = false;
    examPlanPractice.completed = false;
    renderExamTodayCard();
    if ($('examPlanBanner')) $('examPlanBanner').style.display = 'none';
    if ($('examPlanNextBtn')) $('examPlanNextBtn').style.display = 'none';
    if ($('examUploadBtn')) $('examUploadBtn').style.display = '';
    if ($('examFileChip')) $('examFileChip').style.display = 'none';
    examChat.pendingFile = null;
    if ($('examChatInput')) {
      $('examChatInput').placeholder = '目标岗位：Java 后端开发工程师\n学习进度：会 Java 基础，不熟悉 Spring\n（作答时）用户作答：……';
    }
    toast('已返回学习计划');
    switchModule('studyplan');
  });

  $('studyListBtn').addEventListener('click', () => {
    studyChat.selection = '';
    studyChatSend('制定学习计划');
  });
  $('studyPlanBtn').addEventListener('click', () => {
    if (!studyChat.selection) {
      toast('请先查看推荐岗位并选择一个岗位', true);
      return;
    }
    studyChatSend(studyChat.selection + ' 制定学习计划');
  });
  $('studySendBtn').addEventListener('click', () => studyChatSend());
  $('studyChatInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      studyChatSend();
    }
  });

  // ---------- 首次登录引导（三步：选岗 → 录入能力 → 生成推荐） ----------
  const onb = {
    step: 1,
    catalog: [],
    abilities: [],
    recommended: false,
  };

  function onbSetLoading(on, text) {
    if (text) $('onbLoadingText').textContent = text;
    $('onbLoading').classList.toggle('show', !!on);
  }

  function onbUpdatePickHint() {
    const n = $('onbJobGrid').querySelectorAll('input[type=checkbox]:checked').length;
    $('onbPickHint').textContent = n ? `已选 ${n} / 3 个岗位` : '请至少选择 1 个岗位';
  }

  function onbRenderJobs() {
    const grid = $('onbJobGrid');
    if (!onb.catalog.length) {
      grid.innerHTML = '<span class="muted">岗位目录加载失败，请刷新重试</span>';
      return;
    }
    grid.innerHTML = onb.catalog
      .map(
        (j) => `
      <label class="job-pick-item">
        <input type="checkbox" value="${j.id}" />
        <span class="jp-name">${escapeHtml(j.name)}</span>
      </label>`
      )
      .join('');
    grid.querySelectorAll('input[type=checkbox]').forEach((cb) => {
      cb.addEventListener('change', () => {
        cb.closest('.job-pick-item').classList.toggle('picked', cb.checked);
        onbUpdatePickHint();
      });
    });
    onbUpdatePickHint();
  }

  function onbRenderAbilities(names) {
    if (names) {
      names
        .split(/[、,，]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((n) => {
          if (!onb.abilities.includes(n)) onb.abilities.push(n);
        });
    }
    $('onbAbilityTags').innerHTML = onb.abilities.length
      ? onb.abilities.map((n) => `<span class="skill-chip">${escapeHtml(n)}</span>`).join('')
      : '<span class="muted">还没有识别到能力（可跳过，之后在「能力画像」中补充）</span>';
  }

  function onbRenderSteps() {
    document.querySelectorAll('.onb-step').forEach((el) => {
      const s = Number(el.getAttribute('data-step'));
      el.classList.toggle('active', s === onb.step);
      el.classList.toggle('done', s < onb.step);
    });
    document.querySelectorAll('.onb-panel').forEach((p) => p.classList.remove('active'));
    $('onbStep' + onb.step).classList.add('active');
    $('onbPrevBtn').style.display = onb.step > 1 ? '' : 'none';
    $('onbNextBtn').textContent =
      onb.step === 1
        ? '确认并继续'
        : onb.step === 2
        ? '跳过，下一步'
        : onb.recommended
        ? '完成，进入系统'
        : '生成推荐方向';
  }

  async function openOnboarding() {
    try {
      if (!onb.catalog.length) onb.catalog = (await api('/api/interview/jobs')) || [];
    } catch (e) {
      onb.catalog = [];
    }
    onb.step = 1;
    onb.recommended = false;
    $('onbRecList').innerHTML = '';
    onbRenderJobs();
    onbRenderAbilities();
    onbRenderSteps();
    $('onboardingModal').classList.add('show');
  }

  function closeOnboarding() {
    $('onboardingModal').classList.remove('show');
    loadJobs();
    if (state.currentModule === 'profile') loadProfile();
  }

  async function onbGenerate() {
    onbSetLoading(true, '正在计算覆盖率并生成推荐…');
    const btn = $('onbNextBtn');
    btn.disabled = true;
    try {
      const d = await api('/api/interview/recommend', { method: 'POST' });
      onb.recommended = true;
      $('onbRecList').innerHTML = (d.jobs || [])
        .map((r, i) => {
          const rate = Math.max(0, Math.min(100, Number(r.coverage_rate) || 0));
          const badge =
            r.source === 'user_pick'
              ? '<span class="rec-badge pick">你选的</span>'
              : '<span class="rec-badge">系统推荐</span>';
          const meta =
            r.matched != null && r.required != null
              ? `<div class="rec-meta">命中 ${r.matched} / ${r.required} 项要求</div>`
              : '';
          return `
          <div class="rec-item">
            <div class="rec-top">
              <span class="rec-name">${i + 1}. ${escapeHtml(r.job_name)}</span>
              ${badge}
              <span class="rec-rate">${rate}%</span>
            </div>
            <div class="rec-bar"><div class="rec-bar-fill" style="width:${Math.max(2, rate)}%"></div></div>
            ${meta}
          </div>`;
        })
        .join('');
      if (d.warning) toast(d.warning);
      else toast(`已生成 ${d.count} 个推荐方向`);
      onbRenderSteps();
    } catch (err) {
      toast(err.message || '生成失败', true);
    } finally {
      onbSetLoading(false);
      btn.disabled = false;
    }
  }

  $('onbNextBtn').addEventListener('click', async () => {
    if (onb.step === 1) {
      const ids = Array.from($('onbJobGrid').querySelectorAll('input[type=checkbox]:checked')).map((cb) =>
        Number(cb.value)
      );
      if (!ids.length) {
        toast('请至少选择 1 个目标岗位', true);
        return;
      }
      if (ids.length > 3) {
        toast('最多选择 3 个岗位', true);
        return;
      }
      const btn = $('onbNextBtn');
      btn.disabled = true;
      btn.textContent = '保存中…';
      try {
        await api('/api/interview/pick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ job_ids: ids }),
        });
        toast('目标岗位已保存');
        onb.step = 2;
        onbRenderSteps();
      } catch (err) {
        toast(err.message || '保存失败', true);
      } finally {
        btn.disabled = false;
        onbRenderSteps();
      }
    } else if (onb.step === 2) {
      onb.step = 3;
      onbRenderSteps();
    } else {
      if (!onb.recommended) {
        await onbGenerate();
      } else {
        closeOnboarding();
        toast('初始化完成，开始使用吧');
      }
    }
  });

  $('onbPrevBtn').addEventListener('click', () => {
    if (onb.step > 1) {
      onb.step -= 1;
      onbRenderSteps();
    }
  });

  $('onbGenBtn').addEventListener('click', onbGenerate);

  $('onbResumeBtn').addEventListener('click', () => $('onbResumeFile').click());
  $('onbResumeFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    onbSetLoading(true, 'AI 正在解析简历，请稍候（约 5-15 秒）…');
    try {
      const fd = new FormData();
      fd.append('file', f);
      const d = await api('/api/interview/resume', { method: 'POST', body: fd });
      onbRenderAbilities(d.ability_names);
      $('onbResumeHint').textContent = `已解析：${f.name}（${d.count} 项能力）`;
      toast(`简历解析完成，识别到 ${d.count} 项能力`);
    } catch (err) {
      toast(err.message || '简历解析失败', true);
    } finally {
      onbSetLoading(false);
    }
  });

  $('onbAnalyzeBtn').addEventListener('click', async () => {
    const desc = $('onbAbilityDesc').value.trim();
    if (!desc) {
      toast('请输入一段自我介绍', true);
      $('onbAbilityDesc').focus();
      return;
    }
    onbSetLoading(true, 'AI 正在识别能力，请稍候…');
    try {
      const d = await api('/api/interview/ability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: desc }),
      });
      onbRenderAbilities(d.ability_names);
      $('onbAbilityDesc').value = '';
      toast(`本轮识别到 ${d.count} 项能力`);
    } catch (err) {
      toast(err.message || '识别失败', true);
    } finally {
      onbSetLoading(false);
    }
  });

  // ---------- 退出 ----------
  $('logoutBtn').addEventListener('click', async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch (e) {
      /* ignore */
    }
    location.href = '/login.html';
  });

  // ---------- 初始化 ----------
  (async function init() {
    try {
      const me = await api('/api/auth/me');
      state.user = me;
      $('userName').textContent = `${me.real_name}（${me.username}）`;
      $('avatar').textContent = (me.real_name || me.username || '?').charAt(0);
      loadJobs();
      loadStudyDays();
      // 从模拟练习/报告返回时定位到岗位列表
      const initModule = new URLSearchParams(location.search).get('module');
      if (initModule === 'jobs') {
        switchModule('jobs');
      } else {
        // 默认进入能力画像页
        switchModule('profile');
      }
      // recommend_target 中无该用户的 user_pick 记录 → 必定触发初始化引导
      if (me.need_onboarding) {
        openOnboarding();
      }
    } catch (err) {
      /* api() 已在 401 时跳转 */
    }
  })();
})();
