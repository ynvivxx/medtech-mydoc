import { Platform } from 'react-native';

export async function exportTextFile(filename: string, text: string, options: {
  mimeType: string; UTI: string; dialogTitle: string;
}) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: options.mimeType + ';charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return;
  }
  const [{ File, Paths }, sharing] = await Promise.all([import('expo-file-system'), import('expo-sharing')]);
  if (!await sharing.isAvailableAsync()) throw new Error('No system share sheet');
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(text);
  await sharing.shareAsync(file.uri, options);
}
