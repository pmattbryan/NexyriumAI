import { useState, useRef } from 'react';
import { base44 } from '@/api/base44Client';
import { Link } from 'react-router-dom';
import { ArrowLeft, Download, RefreshCw, Wand2, Upload, X, ImageIcon, Sparkles, Loader2, History, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import BeforeAfterPreview from '../components/BeforeAfterPreview';

const STYLES = [
  { id: 'realistic', label: '📷 Realistic' },
  { id: 'cinematic', label: '🎬 Cinematic' },
  { id: 'anime', label: '🎌 Anime' },
  { id: 'cartoon', label: '🎨 Cartoon' },
  { id: '3d', label: '🧊 3D Render' },
  { id: 'digital-art', label: '✨ Digital Art' },
  { id: 'oil-painting', label: '🖼️ Oil Painting' },
  { id: 'watercolor', label: '💧 Watercolor' },
  { id: 'logo', label: '🔷 Logo' },
  { id: 'product', label: '📦 Product' },
  { id: 'poster', label: '📰 Poster' },
  { id: 'neon', label: '💡 Neon' },
];

const RATIOS = [
  { id: 'square', label: '1:1', desc: 'Square' },
  { id: 'portrait', label: '2:3', desc: 'Portrait' },
  { id: 'landscape', label: '3:2', desc: 'Landscape' },
  { id: 'wide', label: '16:9', desc: 'Wide' },
  { id: 'ultrawide', label: '21:9', desc: 'Ultra Wide' },
];

const EDIT_PRESETS = [
  'Remove background', 'Replace background with sunset', 'Make cinematic',
  'Convert to anime style', 'Enhance quality', 'Remove noise',
  'Retouch face naturally', 'Change shirt to black', 'Add dramatic lighting',
  'Turn into a product photo', 'Create profile picture', 'Outpaint borders',
  'Convert to oil painting', 'Add text overlay: SALE', 'Make professional headshot',
  'Apply vintage film look',
];

const STYLE_SUFFIX = {
  realistic: ', ultra realistic, photographic, 8k',
  cinematic: ', cinematic shot, dramatic lighting, movie scene, anamorphic lens',
  anime: ', anime style, Studio Ghibli inspired, vibrant colors',
  cartoon: ', cartoon illustration, bold outlines, flat colors',
  '3d': ', 3D render, octane render, ray tracing, studio lighting',
  'digital-art': ', digital art, concept art, detailed illustration',
  'oil-painting': ', oil painting, textured brushstrokes, classical art',
  watercolor: ', watercolor painting, soft edges, flowing colors',
  logo: ', minimalist logo design, vector art, clean lines, transparent background',
  product: ', product photography, studio lighting, white background, commercial',
  poster: ', movie poster style, bold typography, professional design',
  neon: ', neon glow, cyberpunk aesthetic, dark background, electric colors',
};

export default function ImageStudio() {
  const [tab, setTab] = useState('generate');
  const [prompt, setPrompt] = useState('');
  const [editPrompt, setEditPrompt] = useState('');
  const [style, setStyle] = useState('realistic');
  const [ratio, setRatio] = useState('square');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [generatedImage, setGeneratedImage] = useState('');
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageLoadError, setImageLoadError] = useState('');
  const [uploadedImage, setUploadedImage] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [history, setHistory] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const fileRef = useRef(null);

  const buildPrompt = (base, s) => base + (STYLE_SUFFIX[s] || '');

  const handleGenerate = async () => {
    if (!prompt.trim()) return toast.error('Enter a prompt first');
    setLoading(true); setResult(null); setErrorMessage('');
    setGeneratedImage(''); setImageLoaded(false); setImageLoadError('');
    try {
      const finalPrompt = buildPrompt(prompt, style);
      const { url } = await base44.integrations.Core.GenerateImage({ prompt: finalPrompt });
      setGeneratedImage(url);
      setResult({ type: 'generated', url, prompt: finalPrompt });
      setHistory(h => [{ type: 'generated', url, prompt, style, time: new Date() }, ...h.slice(0, 19)]);
    } catch (error) {
      const message = error?.message || 'Generation failed. Try a different prompt.';
      setErrorMessage(message);
      toast.error(message);
    }
    setLoading(false);
  };

  const handleRegenerate = async () => {
    if (!prompt.trim()) return;
    setLoading(true); setResult(null); setErrorMessage('');
    setGeneratedImage(''); setImageLoaded(false); setImageLoadError('');
    try {
      const finalPrompt = buildPrompt(prompt, style);
      const { url } = await base44.integrations.Core.GenerateImage({ prompt: finalPrompt });
      setGeneratedImage(url);
      setResult({ type: 'generated', url, prompt: finalPrompt });
      setHistory(h => [{ type: 'generated', url, prompt, style, time: new Date() }, ...h.slice(0, 19)]);
    } catch (error) {
      const message = error?.message || 'Regeneration failed.';
      setErrorMessage(message);
      toast.error(message);
    }
    setLoading(false);
  };

  const handleVariation = async () => {
    if (!result?.url) return;
    setLoading(true); setErrorMessage('');
    setGeneratedImage(''); setImageLoaded(false); setImageLoadError('');
    try {
      const { url } = await base44.integrations.Core.GenerateImage({
        prompt: buildPrompt(prompt || 'variation of this image', style),
        existing_image_urls: [result.url],
      });
      setGeneratedImage(url);
      setResult({ type: 'variation', url, prompt });
      setHistory(h => [{ type: 'variation', url, prompt, style, time: new Date() }, ...h.slice(0, 19)]);
    } catch (error) {
      const message = error?.message || 'Variation failed.';
      setErrorMessage(message);
      toast.error(message);
    }
    setLoading(false);
  };

  const handleUpload = async (file) => {
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    if (!isImage) return toast.error('Please upload an image file');
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      setUploadedImage({ url: file_url, name: file.name });
      setTab('edit');
    } catch { toast.error('Upload failed.'); }
    setUploading(false);
  };

  const handleEdit = async () => {
    if (!uploadedImage) return toast.error('Upload an image first');
    if (!editPrompt.trim()) return toast.error('Enter an edit instruction');
    setLoading(true); setResult(null); setErrorMessage('');
    setGeneratedImage(''); setImageLoaded(false); setImageLoadError('');
    try {
      const { url } = await base44.integrations.Core.GenerateImage({
        prompt: buildPrompt(editPrompt, style),
        existing_image_urls: [uploadedImage.url],
      });
      setGeneratedImage(url);
      setResult({ type: 'edited', url, original: uploadedImage.url, prompt: editPrompt });
      setHistory(h => [{ type: 'edited', url, original: uploadedImage.url, prompt: editPrompt, style, time: new Date() }, ...h.slice(0, 19)]);
    } catch (error) {
      const message = error?.message || 'Editing failed. Try a different instruction.';
      setErrorMessage(message);
      toast.error(message);
    }
    setLoading(false);
  };

  const handleDownload = async (url) => {
    const a = document.createElement('a');
    a.href = url; a.download = `nexyrium-${Date.now()}.png`;
    a.target = '_blank'; a.click();
  };

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="h-12 flex items-center px-4 border-b border-border bg-card/50 backdrop-blur-sm shrink-0 gap-3">
        <Link to="/"><Button variant="ghost" size="icon" className="h-8 w-8"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded-lg bg-gradient-to-br from-primary to-pink-500 flex items-center justify-center">
            <Sparkles className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="font-semibold text-sm">Image Studio</span>
        </div>
        <Badge variant="outline" className="text-xs ml-auto">AI-Powered</Badge>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* Left Panel — Controls */}
        <div className="w-80 border-r border-border flex flex-col bg-card/30 shrink-0">
          <Tabs value={tab} onValueChange={setTab} className="flex-1 flex flex-col">
            <TabsList className="mx-3 mt-3 grid grid-cols-2 h-9">
              <TabsTrigger value="generate" className="text-xs gap-1.5"><Wand2 className="h-3 w-3" /> Generate</TabsTrigger>
              <TabsTrigger value="edit" className="text-xs gap-1.5"><ImageIcon className="h-3 w-3" /> Edit Photo</TabsTrigger>
            </TabsList>

            <ScrollArea className="flex-1">
              <TabsContent value="generate" className="mt-0 p-3 space-y-4">
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Prompt</label>
                  <Textarea
                    placeholder="Describe the image you want to create..."
                    value={prompt}
                    onChange={e => setPrompt(e.target.value)}
                    className="text-sm resize-none h-24"
                    onKeyDown={e => { if (e.key === 'Enter' && e.metaKey) handleGenerate(); }}
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Style</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STYLES.map(s => (
                      <button key={s.id} onClick={() => setStyle(s.id)}
                        className={cn("text-xs px-2 py-1.5 rounded-lg border transition-all text-left", style === s.id ? "bg-primary/10 border-primary/40 text-primary font-medium" : "border-border hover:border-primary/30 hover:bg-accent/50")}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Aspect Ratio</label>
                  <div className="flex flex-wrap gap-1.5">
                    {RATIOS.map(r => (
                      <button key={r.id} onClick={() => setRatio(r.id)}
                        className={cn("text-xs px-2.5 py-1 rounded-lg border transition-all", ratio === r.id ? "bg-primary/10 border-primary/40 text-primary font-medium" : "border-border hover:border-primary/30")}>
                        {r.label} <span className="opacity-60">{r.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <Button onClick={handleGenerate} disabled={loading || !prompt.trim()} className="w-full gap-2">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                  {loading ? 'Generating...' : 'Generate Image'}
                </Button>
              </TabsContent>

              <TabsContent value="edit" className="mt-0 p-3 space-y-4">
                {/* Upload area */}
                <div
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={e => { e.preventDefault(); setDragOver(false); handleUpload(e.dataTransfer.files[0]); }}
                  className={cn("border-2 border-dashed rounded-xl p-4 text-center transition-all cursor-pointer", dragOver ? "border-primary bg-accent/50" : "border-border hover:border-primary/40 hover:bg-accent/30")}
                  onClick={() => fileRef.current?.click()}
                >
                  <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => handleUpload(e.target.files?.[0])} />
                  {uploading ? (
                    <div className="flex flex-col items-center gap-2 py-2">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                      <p className="text-xs text-muted-foreground">Uploading...</p>
                    </div>
                  ) : uploadedImage ? (
                    <div className="space-y-2">
                      <img src={uploadedImage.url} alt="" className="w-full rounded-lg max-h-32 object-cover" />
                      <p className="text-xs text-muted-foreground truncate">{uploadedImage.name}</p>
                      <Button variant="outline" size="sm" className="text-xs h-7" onClick={e => { e.stopPropagation(); setUploadedImage(null); }}>
                        <X className="h-3 w-3 mr-1" /> Remove
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2 py-4">
                      <Upload className="h-8 w-8 text-muted-foreground/50" />
                      <p className="text-xs text-muted-foreground">Drop photo here or click to upload</p>
                      <p className="text-[10px] text-muted-foreground/50">JPG, PNG, WEBP supported</p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Edit Instruction</label>
                  <Textarea
                    placeholder="Describe what to change..."
                    value={editPrompt}
                    onChange={e => setEditPrompt(e.target.value)}
                    className="text-sm resize-none h-20"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Quick Edits</label>
                  <div className="flex flex-wrap gap-1">
                    {EDIT_PRESETS.map(p => (
                      <button key={p} onClick={() => setEditPrompt(p)}
                        className="text-[10px] px-2 py-1 rounded-md border border-border hover:border-primary/40 hover:bg-accent/50 transition-all">
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Output Style</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STYLES.slice(0, 6).map(s => (
                      <button key={s.id} onClick={() => setStyle(s.id)}
                        className={cn("text-xs px-2 py-1.5 rounded-lg border transition-all text-left", style === s.id ? "bg-primary/10 border-primary/40 text-primary font-medium" : "border-border hover:border-primary/30")}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <Button onClick={handleEdit} disabled={loading || !uploadedImage || !editPrompt.trim()} className="w-full gap-2">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {loading ? 'Processing...' : 'Apply AI Edit'}
                </Button>
              </TabsContent>
            </ScrollArea>
          </Tabs>
        </div>

        {/* Right Panel — Preview */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 flex items-center justify-center p-6 overflow-auto">
            {loading ? (
              <div className="flex flex-col items-center gap-4">
                <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-primary to-pink-500 flex items-center justify-center animate-pulse">
                  <Sparkles className="h-8 w-8 text-white" />
                </div>
                <div className="text-center">
                  <p className="font-medium text-sm">{tab === 'generate' ? 'Generating your image...' : 'Applying AI edits...'}</p>
                  <p className="text-xs text-muted-foreground mt-1">This usually takes 5–15 seconds</p>
                </div>
                <div className="flex gap-1.5">
                  {[0, 200, 400].map(d => <span key={d} className="h-2 w-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: `${d}ms` }} />)}
                </div>
              </div>
            ) : result ? (
              <div className="w-full max-w-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="text-xs capitalize">{result.type}</Badge>
                  <div className="flex gap-2">
                    {tab === 'generate' && (
                      <>
                        <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8" onClick={handleVariation}>
                          <RefreshCw className="h-3 w-3" /> Variation
                        </Button>
                        <Button variant="outline" size="sm" className="gap-1.5 text-xs h-8" onClick={handleRegenerate}>
                          <RefreshCw className="h-3 w-3" /> Regenerate
                        </Button>
                      </>
                    )}
                    <Button size="sm" className="gap-1.5 text-xs h-8" onClick={() => handleDownload(result.url)}>
                      <Download className="h-3 w-3" /> Download
                    </Button>
                  </div>
                </div>

                {result.type === 'edited' && result.original ? (
                  <BeforeAfterPreview before={result.original} after={result.url} />
                ) : (
                  <div className="relative">
                    {!imageLoaded && !imageLoadError && (
                      <div className="absolute inset-0 flex items-center justify-center rounded-xl border border-border bg-card/60 backdrop-blur-sm z-10">
                        <Loader2 className="h-5 w-5 animate-spin text-primary" />
                      </div>
                    )}
                    <img
                      src={generatedImage || result.url}
                      alt="Generated"
                      className="w-full h-full object-cover rounded-xl border border-border shadow-md"
                      onLoad={() => { setImageLoaded(true); setImageLoadError(''); }}
                      onError={() => {
                        setImageLoaded(false);
                        setImageLoadError('Image failed to load. Try regenerating.');
                      }}
                    />
                  </div>
                )}

                <p className="text-xs text-muted-foreground bg-secondary/50 rounded-lg px-3 py-2 italic">"{result.prompt}"</p>
                {imageLoadError ? (
                  <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
                    {imageLoadError}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="text-center max-w-sm">
                <div className="h-20 w-20 rounded-2xl bg-secondary flex items-center justify-center mx-auto mb-4">
                  <ImageIcon className="h-10 w-10 text-muted-foreground/30" />
                </div>
                <p className="font-medium text-sm">No image yet</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {tab === 'generate' ? 'Enter a prompt and click Generate to create your first image.' : 'Upload a photo and enter an edit instruction.'}
                </p>
                {errorMessage ? (
                  <div className="mt-3 text-left text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg p-2">
                    {errorMessage}
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* History strip */}
          {history.length > 0 && (
            <div className="border-t border-border bg-card/30 p-3">
              <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1">
                <History className="h-3 w-3" /> Recent
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {history.map((h, i) => (
                  <button key={i} onClick={() => setResult({ type: h.type, url: h.url, original: h.original, prompt: h.prompt })}
                    className="shrink-0 h-14 w-14 rounded-lg overflow-hidden border border-border hover:border-primary/40 transition-all">
                    <img src={h.url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
