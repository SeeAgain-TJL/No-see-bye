"use client";

import { discardDraft, readDraft, writeDraft } from "@/lib/tab-drafts";
/* eslint-disable @next/next/no-img-element -- Blob previews remain local until upload. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/providers";
import { Icon } from "@/components/icons";
import { videoPoster } from "@/lib/video-poster";
import { api, bytes, upload } from "@/lib/client";
import { canOptimizePhoto, optimizePhoto } from "@/lib/photo-upload";
import { moods } from "./moods";
import type { Memory, MemoryInput, MediaAsset } from "./types";
type Selected = {
  key: string;
  preview: string;
  file?: File;
  asset?: MediaAsset;
  progress: number;
  preparing?: boolean;
  transferSize?: number;
  error?: string;
};
const localTime = (value: string) =>
  new Date(new Date(value).getTime() + 8 * 3600000).toISOString().slice(0, 16);
const accepted = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
];
export function MemoryEditor({ memory }: { memory?: Memory }) {
  const router = useRouter();
  const { user, notify } = useApp();
  const initial: MemoryInput = {
    title: memory?.title || "",
    content: memory?.content || "",
    happenedAt: memory?.happenedAt || new Date().toISOString(),
    location: memory?.location || "",
    mood: memory?.mood || "",
    tags: memory?.tags || [],
    visibility: memory?.visibility || "private",
    assetIds: memory?.assets.map((a) => a.id) || [],
  };
  const [fields, setFields] = useState(initial);
  const [items, setItems] = useState<Selected[]>(
    memory?.assets.map((a) => ({
      key: a.id,
      preview: a.mime.startsWith("image/") ? a.thumbnailUrl || `${a.url}?variant=preview` : a.url,
      asset: a,
      progress: 100,
    })) || [],
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [optimizeUploads, setOptimizeUploads] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState("");
  const locationRequest = useRef(0);
  const locationAbort = useRef<AbortController | null>(null);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [draft, setDraft] = useState<MemoryInput | null>(null);
  const [draftState, setDraftState] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const blobs = useRef(new Set<string>());
  const savedRef = useRef(false);
  const key = `nsb:draft:${user!.id}:${memory?.id || "new"}`;
  useEffect(() => {
    Promise.resolve().then(() => {
      try {
        const stored = readDraft(key);
        if (stored) setDraft(JSON.parse(stored));
      } catch {
        setDraftState("无法读取草稿");
      }
    });
    const urls = blobs.current;
    return () => {
      locationRequest.current += 1;
      locationAbort.current?.abort();
      abort.current?.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [key]);
  useEffect(() => {
    if (!dirty || busy || savedRef.current) return;
    const timer = setTimeout(() => {
      try {
        writeDraft(key, JSON.stringify(fields));
        setDraftState("草稿仅在当前标签页暂存，关闭或退出登录后清除");
      } catch {
        setDraftState("浏览器空间不足，草稿暂未保存");
      }
    }, 700);
    return () => clearTimeout(timer);
  }, [fields, dirty, busy, key]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  function update<K extends keyof MemoryInput>(name: K, value: MemoryInput[K]) {
    if (name === "location") {
      locationRequest.current += 1;
      locationAbort.current?.abort();
      setLocating(false);
      setLocationStatus("");
    }
    setFields((v) => ({ ...v, [name]: value }));
    setDirty(true);
  }
  function locate() {
    if (busy || locating) return;
    if (!window.isSecureContext) { setLocationStatus("请通过 HTTPS 打开网站后定位，也可以手动填写。"); return; }
    if (!navigator.geolocation) { setLocationStatus("当前浏览器不支持定位，请手动填写。"); return; }
    const request = ++locationRequest.current;
    setLocating(true);
    setLocationStatus("请允许浏览器访问位置…");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      if (request !== locationRequest.current) return;
      setLocationStatus("正在识别附近城市…");
      const controller = new AbortController();
      locationAbort.current = controller;
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const result = await api<{ location: string; approximate: boolean }>("/api/location/nearby", {
          method: "POST", signal: controller.signal,
          body: JSON.stringify({ latitude: Number(coords.latitude.toFixed(2)), longitude: Number(coords.longitude.toFixed(2)) }),
        });
        if (request !== locationRequest.current) return;
        setFields(v => ({ ...v, location: result.location }));
        setDirty(true);
        setLocationStatus(result.approximate ? "已填入附近城市，可手动修改。" : "已填入大致坐标，可手动修改。");
      } catch {
        if (request === locationRequest.current) setLocationStatus("暂时无法识别位置，请重试或手动填写。");
      } finally {
        clearTimeout(timeout);
        if (request === locationRequest.current) setLocating(false);
      }
    }, error => {
      if (request !== locationRequest.current) return;
      setLocating(false);
      setLocationStatus(error.code === 1 ? "未获得定位权限，仍可手动填写地点。" : error.code === 3 ? "定位超时，请重试或手动填写。" : "暂时无法获取位置，请重试或手动填写。");
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  }
  function addFiles(list: FileList | File[]) {
    if (busy) return;
    const additions: Selected[] = [];
    const errors: string[] = [];
    for (const original of Array.from(list)) {
      const fallback: Record<string, string> = {
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        png: "image/png",
        gif: "image/gif",
        webp: "image/webp",
        avif: "image/avif",
        mp4: "video/mp4",
        webm: "video/webm",
        mov: "video/quicktime",
      };
      const file = original.type
        ? original
        : new File([original], original.name, {
            type: fallback[original.name.split(".").pop()!.toLowerCase()] || "",
            lastModified: original.lastModified,
          });
      if (!accepted.includes(file.type)) {
        errors.push(`${file.name}：暂不支持该格式`);
        continue;
      }
      if (
        file.size < 1 ||
        file.size > (file.type.startsWith("video/") ? 200 : 20) * 1024 ** 2
      ) {
        errors.push(
          `${file.name}：${file.type.startsWith("video/") ? "视频不超过 200 MB" : "照片不超过 20 MB"}`,
        );
        continue;
      }
      if (items.length + additions.length >= 12) {
        errors.push("每段记忆最多 12 个附件");
        break;
      }
      if (
        [...items, ...additions].some(
          (i) =>
            i.file?.name === file.name &&
            i.file.size === file.size &&
            i.file.lastModified === file.lastModified,
        )
      )
        continue;
      const preview = URL.createObjectURL(file);
      blobs.current.add(preview);
      additions.push({ key: (typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `file-${Date.now()}-${Math.random().toString(36).slice(2)}`), preview, file, progress: 0 });
    }
    setItems((v) => [...v, ...additions]);
    setError(errors.join("；"));
    if (additions.length) setDirty(true);
  }
  function remove(item: Selected) {
    if (item.preview.startsWith("blob:")) {
      URL.revokeObjectURL(item.preview);
      blobs.current.delete(item.preview);
    }
    setItems((v) => v.filter((x) => x.key !== item.key));
    setDirty(true);
  }
  function reorder(index: number, direction: number) {
    setItems((v) => {
      const next = [...v];
      [next[index], next[index + direction]] = [
        next[index + direction],
        next[index],
      ];
      return next;
    });
    setDirty(true);
  }
  async function transfer(item: Selected, signal: AbortSignal) {
    const source = item.file!;
    const preparing = optimizeUploads && canOptimizePhoto(source);
    const update = (patch: Partial<Selected>) => setItems(current => current.map(entry => entry.key === item.key ? { ...entry, ...patch } : entry));
    update({ error: undefined, progress: 0, preparing, transferSize: undefined });
    let file = source;
    if (preparing) {
      try { file = await optimizePhoto(source, signal); }
      finally { update({ preparing: false }); }
    }
    if (file !== source) update({ transferSize: file.size });
    // Decode a cover while the original is in flight, rather than after it.
    const posterTask = file.type.startsWith('video/') ? videoPoster(file, signal) : null;
    const asset = await upload(file, progress => update({ progress }), signal);
    // Keep a completed original even if poster generation fails or upload is cancelled.
    update({ asset, progress: 100 });
    if(item.file?.type.startsWith("video/")) {
      const poster=await posterTask;
      if(poster&&!signal.aborted)try{
        const response=await fetch(asset.url+"/preview",{method:"POST",body:poster,headers:{"Content-Type":poster.type},signal});
        if(response.ok){const ready=await response.json() as MediaAsset;setItems(v=>v.map(x=>x.key===item.key?{...x,asset:ready}:x));}
      }catch{/* Original media remains available. */}
    }
    return asset;
  }
  async function retryUpload(item:Selected) {
    const controller=new AbortController();abort.current=controller;locationRequest.current += 1;
    locationAbort.current?.abort();
    setLocating(false);
    setLocationStatus("");
    setBusy(true);setError("");setStage("重新上传中…");
    try{await transfer(item,controller.signal);}catch(e){const message=(e as Error).name==="AbortError"?"已取消上传":(e as Error).message;setItems(v=>v.map(x=>x.key===item.key?{...x,error:message}:x));setError(message);}finally{setBusy(false);setStage("");abort.current=null;}
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!fields.title.trim() && !fields.content.trim() && !items.length) {
      setError("写点文字，或者放一张照片吧。");
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    locationRequest.current += 1;
    locationAbort.current?.abort();
    setLocating(false);
    setLocationStatus("");
    setBusy(true);
    setError("");
    try {
      // Two workers keep the connection useful while preserving attachment order.
      // Stay below the API's three-pending-upload limit, including other requests.
      const uploaded = new Array<string>(items.length);
      let cursor = 0, completed = 0;
      let failure: unknown;
      async function worker() {
        while (!controller.signal.aborted) {
          const index = cursor++;
          if (index >= items.length) return;
          const item = items[index];
          if (item.asset) { uploaded[index] = item.asset.id; completed++; continue; }
          if (!item.file) continue;
          setStage('正在上传 ' + completed + ' / ' + items.length);
          try {
            const asset = await transfer(item, controller.signal);
            uploaded[index] = asset.id;
            completed++;
            setStage('正在上传 ' + completed + ' / ' + items.length);
          } catch (err) {
            setItems(v => v.map(x => x.key === item.key ? { ...x, error: (err as Error).message } : x));
            if (!failure) failure = err;
            controller.abort();
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(2, items.length) }, () => worker()));
      if (failure) throw failure;
      const assetIds = uploaded.filter(Boolean);
      if (controller.signal.aborted) return;
      setStage("保存中…");
      const saved = await api<Memory>(
        memory ? `/api/memories/${memory.id}` : "/api/memories",
        {
          method: memory ? "PATCH" : "POST",
          body: JSON.stringify({
            ...fields,
            tags: fields.tags.map((t) => t.trim()).filter(Boolean),
            assetIds,
            ...(memory ? { updatedAt: memory.updatedAt } : {}),
          }),
        },
      );
      savedRef.current = true;
      try {
        discardDraft(key);
      } catch {
        /* Saved record is authoritative. */
      }
      setDirty(false);
      notify(memory ? "记忆已更新" : "记录已保存");
      router.replace(`/memories/${saved.id}`);
      router.refresh();
    } catch (err) {
      setError(
        (err as Error).name === "AbortError"
          ? "已取消。文字和已传好的附件仍在，可以继续保存。"
          : (err as Error).message,
      );
    } finally {
      setBusy(false);
      setStage("");
      abort.current = null;
    }
  }
  return (
    <>
      <Link
        className="text-link back-link"
        href={memory ? `/memories/${memory.id}` : "/memories"}
      >
        <Icon name="back" size={16} />
        回到{memory ? "记忆" : "时间线"}
      </Link>
      <section className="page-heading editor-heading">
        <div>

          <h1>
            {memory ? "编辑记录" : "新建记录"}

          </h1>

        </div>
      </section>
      {draft && (
        <div className="notice draft-notice">
          <span>找到一份本地文字草稿。附件需要重新选择。</span>
          <button
            type="button"
            disabled={busy}
            className="text-link"
            onClick={() => {
              locationRequest.current += 1;
              locationAbort.current?.abort();
              setLocating(false);
              setLocationStatus("");
              setFields((v) => ({ ...v, ...draft, assetIds: v.assetIds }));
              setDraft(null);
              setDirty(true);
            }}
          >
            恢复草稿
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="忽略草稿"
            onClick={() => {
              discardDraft(key);
              setDraft(null);
            }}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      <form onSubmit={save} className="editor-form">
        <div className="editor-main">
          <section className="editor-paper">
            <input
              className="title-input"
              aria-label="记忆标题"
              maxLength={100}
              placeholder="标题（选填）"
              value={fields.title}
              disabled={busy}
              onChange={(e) => update("title", e.target.value)}
            />
            <textarea
              className="body-input"
              aria-label="记忆正文"
              maxLength={20000}
              rows={10}
              placeholder="写点今天的事……"
              value={fields.content}
              disabled={busy}
              onChange={(e) => update("content", e.target.value)}
            />
            <div className="editor-wordcount">
              {fields.content.length.toLocaleString()} / 20,000 字
            </div>
          </section>
          <section className="attachment-section">
            <div className="section-heading">
              <h2>
                照片与影像 <span>{items.length} / 12</span>
              </h2>

            </div>
            <input
              ref={input}
              type="file"
              multiple
              accept={accepted.join(",")}
              className="sr-only"
              tabIndex={-1}
              disabled={busy}
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className={`drop-zone ${dragging ? "dragging" : ""}`}
              disabled={busy}
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
            >
              <span className="upload-circle">
                <Icon name="plus" size={26} />
              </span>
              <strong>拖到这里，或点一下选择文件</strong>
              <span>照片最大 20 MB，视频最大 200 MB · 最多 12 个附件</span>
              <small>
                支持 JPG / PNG / GIF / WebP / AVIF / MP4 / WebM / MOV
              </small>
            </button>
            {items.some(item => !item.asset && item.file && canOptimizePhoto(item.file)) && (
              <label className="photo-upload-option">
                <input type="checkbox" checked={optimizeUploads} disabled={busy} onChange={event => setOptimizeUploads(event.target.checked)} />
                <span><strong>加速上传</strong><small>较大的 JPG 将保存为压缩版，最长边 3072 像素。</small></span>
              </label>
            )}
            {items.length > 0 && (
              <div className="upload-previews">
                {items.map((item, index) => (
                  <div
                    className={`upload-item ${item.error ? "failed" : ""}`}
                    key={item.key}
                  >
                    <div className="upload-preview">
                      {(item.file?.type || item.asset?.mime || "").startsWith(
                        "video/",
                      ) ? (
                        <video
                          src={`${item.preview}#t=0.1`}
                          muted
                          playsInline
                          preload="metadata"
                        />
                      ) : (
                        <img
                          src={item.preview}
                          alt={item.file?.name || item.asset?.filename}
                          loading="lazy"
                          decoding="async"
                        />
                      )}
                      <span className="upload-order">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      {item.asset && (
                        <span className="upload-done">
                          <Icon name="check" size={13} />
                        </span>
                      )}
                      <button
                        className="remove-upload"
                        type="button"
                        aria-label={`移除附件 ${index + 1}`}
                        disabled={busy}
                        onClick={() => remove(item)}
                      >
                        <Icon name="close" size={14} />
                      </button>
                    </div>
                    <span className="upload-filename">
                      {item.file?.name || item.asset?.filename}
                    </span>
                    <div className="upload-info">
                      <span>
                        {item.transferSize ? `${bytes(item.file!.size)} → ${bytes(item.transferSize)}` : bytes(item.asset?.sizeBytes || item.file?.size || 0)}
                      </span>
                      <div>
                        <button
                          type="button"
                          aria-label={`前移附件 ${index + 1}`}
                          disabled={busy || !index}
                          onClick={() => reorder(index, -1)}
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          aria-label={`后移附件 ${index + 1}`}
                          disabled={busy || index === items.length - 1}
                          onClick={() => reorder(index, 1)}
                        >
                          →
                        </button>
                      </div>
                    </div>
                    {busy && !item.asset && !item.preparing && (
                      <progress
                        value={item.progress}
                        max={100}
                        aria-label={`${item.file?.name} 上传进度`}
                      />
                    )}
                    <span className="tiny upload-status">
                      {item.error ||
                        (busy && !item.asset
                          ? (item.preparing ? "正在压缩…" : item.progress === 100 ? "正在处理…" : `${item.progress}%`)
                          : item.asset
                            ? "已就绪"
                            : "等待上传")}
                    </span>
                    {item.error && !item.asset && <button type="button" className="upload-retry" disabled={busy} onClick={()=>retryUpload(item)}>重新上传</button>}
                  </div>
                ))}
              </div>
            )}
            {busy && items.length > 0 && <div className="upload-summary" role="status"><span>{stage}</span><progress aria-label="总上传进度" max={100} value={Math.round(items.reduce((sum,item)=>sum+(item.asset?100:item.progress),0)/items.length)} /></div>}
          </section>
        </div>
        <aside className="editor-options">
          <section className="options-card">
            <h2>记录信息</h2>
            <label>
              <span>
                <Icon name="calendar" size={15} />
                发生时间 · 北京时间
              </span>
              <input
                type="datetime-local"
                required
                min="1900-01-01T00:00"
                max="2100-12-31T23:59"
                disabled={busy}
                value={localTime(fields.happenedAt)}
                onChange={(e) => {
                  if (e.target.value)
                    update(
                      "happenedAt",
                      new Date(`${e.target.value}:00+08:00`).toISOString(),
                    );
                }}
              />
            </label>
            <div className="location-field">
              <div className="option-field-heading">
                <label htmlFor="memory-location"><Icon name="map" size={15} />地点</label>
                <button type="button" className="locate-button" disabled={busy || locating} onClick={locate}>
                  <Icon name="map" size={13} />{locating ? "定位中…" : "自动定位"}
                </button>
              </div>
              <input id="memory-location" maxLength={80} placeholder="比如，回家的路上" disabled={busy}
                value={fields.location} onChange={e => update("location", e.target.value)} aria-describedby="location-status" />
              <small id="location-status" className="location-status" role="status">{locationStatus || "定位到附近城市，也可以自己写。"} <a href="https://www.geonames.org/" target="_blank" rel="noreferrer" className="geodata-credit">GeoNames</a></small>
            </div>
            <fieldset className="mood-field" disabled={busy}>
              <legend>此刻心情</legend>
              <button type="button" className="mood-clear" aria-pressed={!fields.mood} onClick={() => update("mood", "")}>不标记</button>
              <div className="mood-grid">
                {moods.map(m => <button key={m.value} type="button" className="mood-option" aria-label={m.value}
                  aria-pressed={fields.mood === m.value} onClick={() => update("mood", fields.mood === m.value ? "" : m.value)}>
                  <span aria-hidden="true">{m.emoji}</span><span>{m.value}</span>
                </button>)}
              </div>
            </fieldset>
            <label>
              <span>标签</span>
              <input
                placeholder="生活, 散步, 小确幸"
                maxLength={168}
                disabled={busy}
                value={fields.tags.join(",")}
                onChange={(e) =>
                  update(
                    "tags",
                    e.target.value.replace(/，/g, ",").split(",").slice(0, 8),
                  )
                }
              />
              <small>用逗号分隔，最多 8 个，每个 20 字</small>
            </label>
          </section>
          <section className="options-card privacy-options">
            <h2>让谁看见</h2>
            <label
              className={
                fields.visibility === "private"
                  ? "radio-card selected"
                  : "radio-card"
              }
            >
              <input
                type="radio"
                name="visibility"
                value="private"
                checked={fields.visibility === "private"}
                disabled={busy}
                onChange={() => update("visibility", "private")}
              />
              <Icon name="lock" size={18} />
              <span>
                仅自己<small>只有你可以查看</small>
              </span>
            </label>
            <label
              className={
                fields.visibility === "public"
                  ? "radio-card selected"
                  : "radio-card"
              }
            >
              <input
                type="radio"
                name="visibility"
                value="public"
                checked={fields.visibility === "public"}
                disabled={busy}
                onChange={() => update("visibility", "public")}
              />
              <Icon name="globe" size={18} />
              <span>
                公开分享<small>任何访客都可以查看原图和视频</small>
              </span>
            </label>
          </section>
          <div className="editor-save">
            <button className="button wide" type="submit" disabled={busy}>
              {busy ? stage : memory ? "保存修改" : "保存记录"}
              {!busy && <Icon name="arrow" size={17} />}
            </button>
            {busy && stage !== "保存中…" && (
              <button
                type="button"
                className="text-link"
                onClick={() => abort.current?.abort()}
              >
                取消上传
              </button>
            )}
            <span className="tiny muted">
              {draftState || "草稿仅在当前标签页暂存，关闭或退出登录后清除"}
            </span>

          </div>
        </aside>
        {error && (
          <div className="notice error editor-error" role="alert">
            {error}
          </div>
        )}
      </form>
    </>
  );
}
