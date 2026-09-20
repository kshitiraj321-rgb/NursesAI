import React from 'react';
import { View, Text } from 'react-native';

export default function CircularProgress({ 
  progress = 0, 
  size = 70, 
  strokeWidth = 8, 
  color = '#005A6F', 
  trackColor = '#F5F5F5' 
}: any) {
  const radius = size / 2;
  const percent = Math.min(100, Math.max(0, progress * 100));

  // Native SVG-free reliable circular indicator using dashed/solid border logic
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: radius, borderWidth: strokeWidth, borderColor: trackColor }} />
      <View style={{ 
        width: size, height: size, borderRadius: radius, borderWidth: strokeWidth, 
        borderColor: percent > 0 ? color : trackColor, 
        alignItems: 'center', justifyContent: 'center', 
        borderStyle: percent < 100 && percent > 0 ? 'dashed' : 'solid' 
      }}>
        <Text className="font-sans font-bold text-navy text-sm">
          {Math.round(percent)}%
        </Text>
      </View>
    </View>
  );
}
