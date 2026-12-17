import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Vedzmani | ودزمانی";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The exact user-supplied light-mode VZ artwork, fitted to the Open Graph canvas.
const banner = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAABLAAAAJ2AQMAAAB1jukfAAAABlBMVEX+/v4BAQF0nCXuAAAEXUlEQVR42u3cTW7bMBCGYVoxUO/qG1g3sW8WHc0H6YJH0FILgdOFbEd/bgvwYzkI3gcokKKoMBlS+oZy2hAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKjhYmbx8fWHLaS8Kzc5f7kPIZwfXx+l33CjutBp+dua3Rq25TyNlbv1XLyzn0Wct6TdNrJWWanYPd6oLnDb3qTVmJnNvpy5O3lAeFrE7vErhMPqT6p26+6z19fXLlpFolVdxLh5qj5vgOqZ2BaIxMyyep934lcYnqVJnVnWH0aImmWNhZJasIhHd5EYDmY27kVirNote3eFWH0RS0RiblndtiIJ0TnKDsuV7ep2675TQhequ+wMovln6hLT6UFx9sgsq98+4CXfaJlZfqxc1rAdHo5+uzVULmvcTjYnRVJnlpX+NuPXW8Tj3rRat6ydEaJVnB/1W/7m4U7cHyGqx+J1c4JWRKJkEQv0JresuN5NkqTWb/lGEYnZZe2MEC4z8aiIxOyyNiPEyUW3xncrW38RT+tIjNXLSuusbl0sor07plW2zprP/Pe5Cp+rskxSlmLLH/5lYf9zWavjviYS5U95TSTmlxVVA6m2rL5EJGoWsfXXrVVWSw6v+i2vicT8ssZQ4oOM7LJSgcOr4hH/+sRAGYnZ3SqTy/lv1S0Ea978ruKduDjuH7xs+e0GTy7KWhz3RUktKCsWiERRt+QjRH5Z/fps1rvpVuuvW4sRQpTUgrJGj5E4/dDP6+a7ik6J+d1KRW9JzQgheZ8r6ZZJg1/3gOiWV3HSrXmXVJGoKKvEA0F08um0Sa0oK+ojUdWtm79F7L+yWhWJirKGApEoWsRzcOfDzHrp4VU9QqgiUbGIm08MfJRliwxy062vy8gi8bt+Vv3I6oM2EmUvKbvdY2PVsuI8qV0NNlNWyyJRUlavHwpV3WqLnPmz/Hj+yLcuEhXdGmcjhPnp1iurZUkt6VaSR6Jsy4tHCEVZpj68iro1O+4PvhZRvJCSsh4jhOzwKuxWp4xETVkxqMm6dfP0PnfycwrFq+6UKOnWMJu5nI0QvTISNd0aX0+G5G3LT4+u0VNZKYQQpYEhuZatN7+fRbzLX4/k+zSbjfRuunUPNiV19Hcnnt1lYgzJXySGcLFRGomibvVh1Eaiam8N3g6vU1Zrk1rUrTH0ysOrbhHja5RwVFZ6XGnw1i2PkRiCOBKFHwpLf/i0kXXrHKZ/lC5pWqPaWsssyq1MVFZav8/1UdavdSTefTwgdu6B3FOUbNfrrluoWxaclKX9L0eaMhdKXso6bt5KeLwTvZR12pmh3XWr91LWWZk9urJan3srKCNR+gJcSPZwlkZioUU0L3tL/L9wNUWuk3zeiaOXso4+F1EbiYUWsQ8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHxrvwFXMnhcBxHScwAAAABJRU5ErkJggg==";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
        }}
      >
        <img
          src={banner}
          alt="Vedzmani VZ logo"
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />
      </div>
    ),
    { ...size },
  );
}
