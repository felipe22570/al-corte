import { notFound } from "next/navigation";

/** Unknown paths show the not-found screen inside the app frame. */
export default function MissingPage() {
  notFound();
}
