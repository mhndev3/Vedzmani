"""Safe upload-time image decoding and WebP normalization for admin media."""
from io import BytesIO
from pathlib import Path
import warnings

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError


def uploaded_image_to_webp(
    upload,
    *,
    max_input_bytes=8 * 1024 * 1024,
    max_output_bytes=8 * 1024 * 1024,
    max_pixels=40_000_000,
    allow_animated=False,
):
    """Decode a supported raster upload and return a metadata-stripped WebP ContentFile."""
    if upload.size <= 0 or upload.size > max_input_bytes:
        raise ValueError("image_input_size_invalid")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(upload) as source:
                if source.format not in {"JPEG", "PNG", "WEBP"}:
                    raise ValueError("image_format_invalid")
                if not allow_animated and getattr(source, "n_frames", 1) != 1:
                    raise ValueError("image_animation_not_supported")
                if source.width < 1 or source.height < 1 or source.width * source.height > max_pixels:
                    raise ValueError("image_dimensions_invalid")
                source.verify()

        upload.seek(0)
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(upload) as source:
                oriented = ImageOps.exif_transpose(source)
                oriented.load()
                if oriented.width < 1 or oriented.height < 1 or oriented.width * oriented.height > max_pixels:
                    raise ValueError("image_dimensions_invalid")
                has_alpha = "A" in oriented.getbands() or "transparency" in oriented.info
                converted = oriented.convert("RGBA" if has_alpha else "RGB")
                output = BytesIO()
                try:
                    converted.save(output, format="WEBP", quality=88, method=6)
                finally:
                    converted.close()
                payload = output.getvalue()
    except ValueError:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ValueError("image_decode_failed") from exc

    if not payload or len(payload) > max_output_bytes:
        raise ValueError("image_output_size_invalid")
    stem = Path(upload.name).stem[:80] or "image"
    return ContentFile(payload, name=f"{stem}.webp")
