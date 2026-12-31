"use client";
import { motion } from "framer-motion";
export default function Template({ children }: { children: React.ReactNode }) {
  // Transform only: content stays visible even before JavaScript runs.
  return <motion.div initial={{ y: 6 }} animate={{ y: 0 }} transition={{ duration: 0.2 }}>{children}</motion.div>;
}
