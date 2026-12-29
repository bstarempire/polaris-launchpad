import type { Metadata } from "next";
import HomeScreen from "./components/HomeScreen";

export const metadata: Metadata = {
  title: "Polaris Pad — Launches rise from the dark",
  description:
    "Create tokens, launch projects, discover opportunities and grow your Web3 community on GIWA Sepolia.",
  openGraph: {
    title: "Polaris Pad — Launches rise from the dark",
    description:
      "Create tokens, launch projects, discover opportunities and grow your Web3 community on GIWA Sepolia.",
    type: "website",
  },
};

export default function Page() {
  return <HomeScreen />;
}
