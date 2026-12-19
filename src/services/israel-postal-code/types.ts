export type PostalCodeSearchResponse = {
  readonly results?: readonly {
    readonly zipcode: string;
    readonly raw: {
      readonly location_name: string;
      readonly street_name: string;
      readonly house_number: string; // Zero-padded, e.g. "00050"
    };
  }[];
};

export type PostalAddress = {
  readonly street: string;
  readonly houseNumber: number;
  readonly city: string;
};

export type PostalCodeMatch = PostalAddress & {
  readonly postalCode: string;
};
