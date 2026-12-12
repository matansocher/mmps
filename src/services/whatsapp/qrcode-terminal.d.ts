declare module 'qrcode-terminal' {
  const qrcode: {
    generate(input: string, options: { readonly small?: boolean }, callback: (image: string) => void): void;
  };
  export default qrcode;
}
