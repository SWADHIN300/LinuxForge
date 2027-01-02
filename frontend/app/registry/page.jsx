'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { registryApi } from '@/lib/api';

function formatCreated(value) {
  if (!value) return 'Unknown';

  const created = new Date(value);
  if (Number.isNaN(created.getTime())) return value;

  const diffMs = Date.now() - created.getTime();
  const diffMins = Math.max(1, Math.floor(diffMs / 60000));

  if (diffMins < 60) return `${diffMins}m ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return created.toLocaleDateString();
}

function normalizeImage(image, idx = 0) {
  return {
    id: image.id || `${image.name || 'image'}-${image.tag || idx}`,
    name: image.name || 'unnamed',
    tag: image.tag || 'latest',
    size: image.size || '—',
    layers: Number(image.layers) || 0,
    created: formatCreated(image.created_at),
    createdAt: image.created_at || '',
    runtime: image.runtime || 'linux',
    cmd: image.cmd || '/bin/sh',
    digest: image.digest || '',
    description: image.description || '',
    source: image.committed_from || image.rootfs_path || '',
    expanded: idx === 0,
  };
}

export default function RegistryPage() {
  const [images, setImages] = useState([]);
  const [pushOpen, setPushOpen] = useState(false);
  const [mode, setMode] = useState('upload');
  const [imageName, setImageName] = useState('');
  const [tag, setTag] = useState('latest');
  const [contextDir, setContextDir] = useState('examples/node-app');
  const [buildCommand, setBuildCommand] = useState('');
  const [nodeRuntime, setNodeRuntime] = useState(true);
  const [filter, setFilter] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileInputRef = useRef(null);

  const loadImages = async () => {
    try {
      const data = await registryApi.list();
      setLoadError('');
      const list = Array.isArray(data) ? data : data?.images || [];
      setImages(list.map((image, idx) => normalizeImage(image, idx)));
    } catch (err) {
      setLoadError(err.message || 'Failed to load registry images.');
      setImages([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => { if (active) loadImages(); });
    return () => { active = false; };
  }, []);

  const filteredImages = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return images;
    return images.filter((img) =>
      [img.name, img.tag, img.runtime, img.description, img.cmd]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(query))
    );
  }, [filter, images]);

  const totalSize = useMemo(() => {
    return images.reduce((count, image) => {
      const match = String(image.size).trim().match(/^([\d.]+)\s*(B|KB|MB|GB|TB)$/i);
      return count + (match ? Number(match[1]) * 1024 ** ['B', 'KB', 'MB', 'GB', 'TB'].indexOf(match[2].toUpperCase()) : 0);
    }, 0);
  }, [images]);

  const repositories = useMemo(() => {
    return new Set(images.map((image) => image.name)).size;
  }, [images]);

  const toggleExpand = (id) => {
    setImages((prev) =>
      prev.map((img) => (img.id === id ? { ...img, expanded: !img.expanded } : img))
    );
  };

  const resetModal = () => {
    setPushOpen(false);
    setMode('upload');
    setImageName('');
    setTag('latest');
    setContextDir('examples/node-app');
    setBuildCommand('');
    setNodeRuntime(true);
    setSelectedFile(null);
    setUploading(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleUpload = async () => {
    const trimmedName = imageName.trim();
    const trimmedTag = tag.trim() || 'latest';

    setError('');
    setSuccess('');

    if (!trimmedName) {
      setError('Image name is required.');
      return;
    }

    if (!selectedFile) {
      setError('Choose a tar.gz archive before uploading.');
      return;
    }

    setUploading(true);
    try {
      await registryApi.upload(selectedFile, `${trimmedName}:${trimmedTag}`);
      await loadImages();
      setSuccess(`Imported ${trimmedName}:${trimmedTag} into the local registry.`);
      resetModal();
    } catch (err) {
      setError(err.message || 'Image upload failed.');
      setUploading(false);
    }
  };

  const handleBuild = async () => {
    const trimmedName = imageName.trim();
    const trimmedTag = tag.trim() || 'latest';
    const trimmedContext = contextDir.trim();

    setError('');
    setSuccess('');

    if (!trimmedName) {
      setError('Image name is required.');
      return;
    }

    if (!trimmedContext) {
      setError('Context directory is required.');
      return;
    }

    setUploading(true);
    try {
      await registryApi.build({
        image: `${trimmedName}:${trimmedTag}`,
        contextDir: trimmedContext,
        cmd: buildCommand.trim(),
        node: nodeRuntime,
      });
      await loadImages();
      setSuccess(`Built ${trimmedName}:${trimmedTag} from ${trimmedContext}.`);
      resetModal();
    } catch (err) {
      setError(err.message || 'Image build failed.');
      setUploading(false);
    }
  };

  return (
    <div className="lf-section space-y-8 animate-fade-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="lf-title mb-2">Container Registry</h1>
          <p className="text-lf-muted">{process.env.NEXT_PUBLIC_PRACTICE === 'true'
            ? 'Practice images saved in this browser.'
            : 'Images in the local LinuxForge registry. Docker images are listed separately in Run container.'}</p>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-4">
          <div className="relative max-w-full">
            <span aria-hidden="true" className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-lf-muted">search</span>
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="h-10 rounded border border-lf-muted pl-12 pr-4 text-sm w-72 max-w-full" aria-label="Filter registry"
              placeholder="Filter registry..."
            />
          </div>
          <button onClick={() => setPushOpen(true)} className="lf-btn lf-primary">
            <span aria-hidden="true" className="material-symbols-outlined">add</span>Create Image
          </button>
        </div>
      </div>

      {(error || success) && (
        <div className={`rounded border px-5 py-4 text-sm ${error ? 'border-lf-muted bg-lf-soft text-lf-ink' : 'border-lf-accent/20 bg-lf-accent/10 text-lf-hover'}`}>
          {error || success}
        </div>
      )}

      <dl className="lf-summary">
        {[
          ['Images', images.length],
          ['Repositories', repositories],
          ['Total size', (totalSize / 1048576).toFixed(2) + ' MiB'],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{loading || loadError ? '—' : value}</dd>
          </div>
        ))}
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse [overflow-wrap:normal]">
          <thead>
            <tr className="border-b border-lf-rule font-mono">
              {['Image Name','Tag','Size','Layers','Created','Actions'].map((h) => (
                <th key={h} className="px-6 py-4 text-xs font-bold uppercase tracking-widest text-lf-muted">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-lf-rule">
            {loading && (
              <tr>
                <td colSpan={6} className="px-6 py-10 text-center text-lf-muted">Loading registry images...</td>
              </tr>
            )}

            {!loading && filteredImages.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-10 text-center text-lf-muted">{loadError || 'No registry images found.'}</td>
              </tr>
            )}

            {!loading && filteredImages.map((img) => (
              <FragmentRow key={img.id} image={img} onToggle={() => toggleExpand(img.id)} />
            ))}
          </tbody>
        </table>
      </div>

      {pushOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/45" onClick={resetModal} />
          <div className="relative bg-lf-paper border border-lf-rule rounded w-full max-w-xl max-h-full overflow-y-auto">
            <div className="p-4 sm:p-7">
              <div className="flex items-start justify-between mb-8">
                <div>
                  <h2 className="text-2xl font-bold font-['Space_Grotesk'] mb-1 text-lf-ink">Create Image</h2>
                  <p className="text-lf-muted text-sm">{process.env.NEXT_PUBLIC_PRACTICE === 'true'
                    ? 'Practice mode saves image details in this browser. Files stay on your device.'
                    : 'Build from a local context folder or import a rootfs tarball.'}</p>
                </div>
                <button onClick={resetModal} aria-label="Close dialog" className="lf-tool"><span className="material-symbols-outlined">close</span></button>
              </div>
              <div className="mb-6 flex gap-2 rounded bg-lf-soft p-1">
                {[
                  { id: 'upload', label: 'Import Tarball' },
                  { id: 'build', label: 'Build From Context' },
                ].map((option) => (
                  <button
                    key={option.id}
                    aria-pressed={mode === option.id}
                    onClick={() => setMode(option.id)}
                    className={`flex-1 rounded px-4 py-2 text-sm font-semibold transition-colors ${mode === option.id ? 'bg-lf-accent text-lf-on-accent' : 'text-lf-muted hover:text-lf-ink'}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="imageName" className="block text-sm font-semibold mb-2">Image Name</label>
                    <input id="imageName" value={imageName} onChange={(e) => setImageName(e.target.value)} placeholder="e.g. web-app" className="lf-field" />
                  </div>
                  <div>
                    <label htmlFor="tag" className="block text-sm font-semibold mb-2">Tag</label>
                    <input id="tag" value={tag} onChange={(e) => setTag(e.target.value)} className="lf-field" />
                  </div>
                </div>
                {mode === 'upload' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full p-8 border-2 border-dashed border-lf-rule rounded flex flex-col items-center justify-center bg-lf-paper hover:border-lf-accent/50 transition-colors cursor-pointer group"
                    >
                      <div className="h-12 w-12 rounded-full bg-lf-accent/10 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                        <span className="material-symbols-outlined text-lf-accent">cloud_upload</span>
                      </div>
                      <div className="text-sm font-semibold text-lf-ink mb-1">
                        {selectedFile ? selectedFile.name : 'Choose image tarball'}
                      </div>
                      <div className="text-xs text-lf-muted">Supported: `.tar.gz` root filesystem archives</div>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".tar,.gz,.tgz,.tar.gz"
                      className="hidden"
                      onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    />
                  </>
                ) : (
                  <div className="space-y-4 rounded border border-lf-rule bg-lf-paper p-5">
                    <div>
                      <label htmlFor="contextDir" className="block text-sm font-semibold mb-2">Context Directory</label>
                      <input id="contextDir" value={contextDir} onChange={(e) => setContextDir(e.target.value)} placeholder="e.g. examples/node-app" className="lf-field" />
                    </div>
                    <div>
                      <label htmlFor="buildCommand" className="block text-sm font-semibold mb-2">Start Command</label>
                      <input id="buildCommand" value={buildCommand} onChange={(e) => setBuildCommand(e.target.value)} placeholder="Optional override, e.g. npm start" className="lf-field" />
                    </div>
                    <button
                      type="button"
                      aria-pressed={nodeRuntime}
                      onClick={() => setNodeRuntime((prev) => !prev)}
                      className={`flex items-center justify-between rounded border px-4 py-3 text-sm transition-colors ${nodeRuntime ? 'border-lf-accent/40 bg-lf-accent/10 text-lf-hover' : 'border-lf-rule bg-lf-paper text-lf-muted'}`}
                    >
                      <span>Use Node runtime hint</span>
                      <span className="font-mono text-xs">{nodeRuntime ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3 mt-8">
                <button
                  onClick={mode === 'upload' ? handleUpload : handleBuild}
                  disabled={uploading}
                  className="lf-btn lf-primary flex-1"
                >
                  {uploading ? (mode === 'upload' ? 'Uploading...' : 'Building...') : (mode === 'upload' ? 'Start Upload' : 'Build Image')}
                </button>
                <button onClick={resetModal} disabled={uploading} className="lf-btn">Cancel</button>
              </div>
            </div>
            <div className="bg-lf-paper p-4 border-t border-lf-rule">
              <div className="flex items-center gap-2 mb-2">
                <div className="h-2 w-2 rounded-full bg-lf-accent animate-pulse" />
                <span className="text-[10px] font-mono text-lf-accent uppercase tracking-widest">{mode === 'upload' ? 'Ready for Import' : 'Ready for Build'}</span>
              </div>
              <div className="text-[11px] font-mono text-lf-muted">
                {mode === 'upload'
                  ? '> mycontainer import archive.tar.gz image:tag'
                  : '> mycontainer image build ./context image:tag --node'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FragmentRow({ image, onToggle }) {
  return (
    <>
      <tr className="hover:bg-lf-soft transition-colors cursor-pointer" onClick={onToggle}>
        <td className="px-6 py-4">
          <div className="flex items-center gap-3">
            <span className={`material-symbols-outlined ${image.expanded ? 'text-lf-accent' : 'text-lf-muted'}`}>box</span>
            <span className="font-semibold text-lf-ink">{image.name}</span>
          </div>
        </td>
        <td className="px-6 py-4"><span className="font-mono bg-lf-soft px-2 py-1 rounded text-xs text-lf-ink">{image.tag}</span></td>
        <td className="px-6 py-4 text-lf-muted">{image.size}</td>
        <td className="px-6 py-4 text-lf-muted">{image.layers} layers</td>
        <td className="px-6 py-4 text-lf-muted">{image.created}</td>
        <td className="px-6 py-4">
          <button aria-expanded={image.expanded} aria-label={`Image details for ${image.name}`} className="p-2 hover:bg-lf-soft rounded transition-colors text-lf-muted">
            <span className="material-symbols-outlined">{image.expanded ? 'expand_less' : 'expand_more'}</span>
          </button>
        </td>
      </tr>
      {image.expanded && (
        <tr className="bg-lf-paper">
          <td className="px-6 py-5 bg-lf-soft" colSpan={6}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="min-w-0">
                <div className="text-xs font-mono text-lf-muted uppercase tracking-widest mb-1">Runtime</div>
                <div className="text-sm text-lf-ink font-mono">{image.runtime}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-mono text-lf-muted uppercase tracking-widest mb-1">Command</div>
                <div className="text-sm text-lf-ink font-mono break-all">{image.cmd}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-mono text-lf-muted uppercase tracking-widest mb-1">Source</div>
                <div className="text-sm text-lf-ink font-mono break-all">{image.source || 'Direct import'}</div>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-mono text-lf-muted uppercase tracking-widest mb-1">Digest</div>
                <div className="text-sm text-lf-ink font-mono break-all">{image.digest || 'Not available'}</div>
              </div>
              {image.description && (
                <div className="min-w-0 md:col-span-2">
                  <div className="text-xs font-mono text-lf-muted uppercase tracking-widest mb-1">Description</div>
                  <div className="text-sm text-lf-ink">{image.description}</div>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
