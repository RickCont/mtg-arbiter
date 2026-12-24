import { useEffect, useRef, useState } from "react";
import { Popup } from "./Popup.tsx";

interface Props {
  onPhoto: (photo: Blob) => void;
  /** Chiamato dal tocco su Dalla galleria: deve aprire la scelta della foto subito, finché vale il tocco. */
  onGallery: () => void;
  onClose: () => void;
}

/** La fotocamera posteriore, a tutta risoluzione: i titoli delle carte su un tavolo sono piccoli. */
const CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: "environment" }, width: { ideal: 4096 }, height: { ideal: 3072 } },
};

function problem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "La fotocamera non ha il permesso: lo si dà dalle impostazioni del sito. Intanto si può scegliere una foto dalla galleria.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Nessuna fotocamera trovata: si può scegliere una foto dalla galleria.";
  return "La fotocamera non si apre: si può scegliere una foto dalla galleria.";
}

/** Quello che si vede nell'anteprima, come JPEG. */
async function frame(video: HTMLVideoElement): Promise<Blob> {
  const canvas = new OffscreenCanvas(video.videoWidth, video.videoHeight);
  canvas.getContext("2d")!.drawImage(video, 0, 0);
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
}

const landscape = (width: number, height: number) => width > height;

/**
 * La foto del sensore, di solito più grande dell'anteprima. Su alcuni telefoni esce ruotata rispetto a ciò che si vede:
 * allora vale l'anteprima, perché il lettore raddrizza le righe capovolte ma non quelle di traverso.
 */
async function still(track: MediaStreamTrack, video: HTMLVideoElement): Promise<Blob | undefined> {
  if (typeof ImageCapture === "undefined") return undefined;
  try {
    const photo = await new ImageCapture(track).takePhoto();
    const bitmap = await createImageBitmap(photo, { imageOrientation: "from-image" });
    const same = landscape(bitmap.width, bitmap.height) === landscape(video.videoWidth, video.videoHeight);
    const larger = bitmap.width * bitmap.height > video.videoWidth * video.videoHeight;
    bitmap.close();
    return same && larger ? photo : undefined;
  } catch {
    return undefined;
  }
}

/**
 * La fotocamera dentro l'app. Aprire l'app Fotocamera del telefono manderebbe l'app in secondo piano, e Android può
 * chiuderla per liberare memoria: al ritorno la foto andrebbe persa. Lo stream si ferma appena si scatta o si chiude.
 */
export function Camera({ onPhoto, onGallery, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream>();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string>();
  const [shooting, setShooting] = useState(false);

  useEffect(() => {
    let closed = false;
    let opened: MediaStream | undefined;
    const stop = (media: MediaStream) => media.getTracks().forEach((track) => track.stop());
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(problem(undefined));
      return;
    }
    navigator.mediaDevices.getUserMedia(CONSTRAINTS).then((media) => {
      if (closed) return stop(media);
      opened = media;
      setStream(media);
    }, (failure: unknown) => !closed && setError(problem(failure)));
    return () => {
      closed = true;
      if (opened) stop(opened);
    };
  }, []);

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream]);

  async function shoot() {
    const element = video.current!;
    setShooting(true);
    const photo = (await still(stream!.getVideoTracks()[0]!, element)) ?? (await frame(element));
    onPhoto(photo);
  }

  return (
    <Popup title="Fotografa le carte" onClose={onClose}>
      <div className="camera">
        {error
          ? <p className="hint" role="alert">{error}</p>
          : <video ref={video} aria-label="Anteprima della fotocamera" autoPlay muted playsInline onLoadedData={() => setReady(true)} />}
        <div className="camera-actions">
          {!error && <button type="button" className="primary" disabled={!ready || shooting} onClick={() => void shoot()}>Scatta</button>}
          <button type="button" onClick={onGallery}>Dalla galleria</button>
        </div>
      </div>
    </Popup>
  );
}
