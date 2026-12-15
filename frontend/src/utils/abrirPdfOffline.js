import { Platform } from "react-native";

const TIPO_PDF = "application/pdf";
const PERMISO_DE_LECTURA = 1;

export async function abrirPdfOffline(uri) {
  if (Platform.OS === "android") {
    const { getContentUriAsync } = require("expo-file-system/legacy");
    const { startActivityAsync } = require("expo-intent-launcher");
    const contentUri = await getContentUriAsync(uri);
    await startActivityAsync("android.intent.action.VIEW", {
      data: contentUri,
      flags: PERMISO_DE_LECTURA,
      type: TIPO_PDF,
    });
    return;
  }

  const { isAvailableAsync, shareAsync } = require("expo-sharing");
  if (!(await isAvailableAsync())) {
    throw new Error("No se puede abrir el PDF en este dispositivo.");
  }
  await shareAsync(uri, { mimeType: TIPO_PDF, UTI: "com.adobe.pdf" });
}