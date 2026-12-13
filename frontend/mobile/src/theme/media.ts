import type { ImageSourcePropType } from 'react-native';

export const MEDIA: {
  doctors: {
    akhmetov: ImageSourcePropType;
    karimova: ImageSourcePropType;
    nurpeisov: ImageSourcePropType;
    defaultAvatar: ImageSourcePropType;
  };
  patients: {
    azamat: ImageSourcePropType;
  };
  banners: {
    mri: ImageSourcePropType;
    therapy: ImageSourcePropType;
    lab: ImageSourcePropType;
    cardio: ImageSourcePropType;
  };
} = {
  doctors: {
    akhmetov: require('../../assets/images/doc_male_1.jpg'),
    karimova: require('../../assets/images/doc_female_1.jpg'),
    nurpeisov: require('../../assets/images/doc_male_2.jpg'),
    defaultAvatar: require('../../assets/images/doc_male_1.jpg'),
  },
  patients: {
    azamat: require('../../assets/images/patient_male_1.jpg'),
  },
  banners: {
    mri: require('../../assets/images/banner_mri.jpg'),
    therapy: require('../../assets/images/banner_therapy.jpg'),
    lab: require('../../assets/images/banner_lab.jpg'),
    cardio: require('../../assets/images/banner_cardio.jpg'),
  },
};
