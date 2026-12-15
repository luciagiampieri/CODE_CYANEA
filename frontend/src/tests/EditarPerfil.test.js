import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";

import { appAlert } from "../components/ui/AppDialog";
import EditProfileScreen from "../screens/EditProfileScreen";
import {
  deleteCurrentUser,
  getCurrentUser,
  updateCurrentUser,
  uploadProfilePhoto,
  verifyPassword,
} from "../services/api";

const mockLogout = jest.fn();
const mockAvatar = {};

jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useFocusEffect: (callback) => {
    const { useEffect } = require("react");
    useEffect(callback, [callback]);
  },
}));
jest.mock("expo-image-picker", () => ({
  __esModule: true,
  MediaTypeOptions: { Images: "Images" },
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock("../context/AuthContext", () => ({
  useAuth: () => ({ logout: (...args) => mockLogout(...args) }),
}));
jest.mock("../services/api", () => ({
  deleteCurrentUser: jest.fn(),
  getCurrentUser: jest.fn(),
  updateCurrentUser: jest.fn(),
  uploadProfilePhoto: jest.fn(),
  verifyPassword: jest.fn(),
}));
jest.mock("../components/ui/AppDialog", () => ({ __esModule: true, appAlert: jest.fn() }));
jest.mock("../components/ui/AppModal", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ visible, children }) => (visible ? <View>{children}</View> : null),
  };
});
jest.mock("../components/ui/Avatar", () => ({
  __esModule: true,
  default: (props) => {
    Object.assign(mockAvatar, props);
    return null;
  },
}));
jest.mock("../components/ui/ScreenHeader", () => ({ __esModule: true, default: () => null }));
jest.mock("../components/ui/PrimaryButton", () => {
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ label, onPress, testID }) => (
      <Pressable onPress={onPress} testID={testID || `button-${label}`}>
        <Text>{label}</Text>
      </Pressable>
    ),
  };
});

const navigation = { goBack: jest.fn() };
const perfil = {
  nombre: "Ana",
  apellido: "Gómez",
  nombreUsuario: "anagomez",
  email: "ana@test.com",
  fotoUrl: "https://foto.test/ana.jpg",
  proveedorAutenticacion: "local",
};

async function abrir(cambios = {}) {
  getCurrentUser.mockResolvedValue({ ...perfil, ...cambios });
  const utils = await render(<EditProfileScreen navigation={navigation} />);
  await waitFor(() =>
    expect(utils.getByPlaceholderText("Nombre").props.value).toBe("Ana")
  );
  return utils;
}

beforeEach(() => {
  jest.clearAllMocks();
  [
    deleteCurrentUser,
    getCurrentUser,
    updateCurrentUser,
    uploadProfilePhoto,
    verifyPassword,
    ImagePicker.launchImageLibraryAsync,
    mockLogout,
  ].forEach((funcion) => {
    funcion.mockReset();
    funcion.mockResolvedValue({});
  });
});

describe("datos del perfil", () => {
  test("muestra los datos y no permite editar el correo", async () => {
    const utils = await abrir();
    expect(utils.getByPlaceholderText("Apellido").props.value).toBe("Gómez");
    expect(utils.getByPlaceholderText("Nombre de usuario").props.value).toBe("anagomez");
    expect(utils.getByDisplayValue("ana@test.com").props.editable).toBe(false);
  });

  test("informa si no pudo cargar el perfil", async () => {
    getCurrentUser.mockRejectedValue(new Error("Sin servicio"));
    const utils = await render(<EditProfileScreen navigation={navigation} />);
    expect(await utils.findByText("Sin servicio")).toBeTruthy();
  });

  test("exige nombre, apellido y usuario", async () => {
    const utils = await abrir();
    for (const campo of ["Nombre", "Apellido", "Nombre de usuario"]) {
      await fireEvent.changeText(utils.getByPlaceholderText(campo), "   ");
    }
    await fireEvent.press(utils.getByTestId("button-Guardar cambios"));
    expect(utils.getByText("El nombre es obligatorio.")).toBeTruthy();
    expect(utils.getByText("El apellido es obligatorio.")).toBeTruthy();
    expect(utils.getByText("El nombre de usuario es obligatorio.")).toBeTruthy();
    expect(updateCurrentUser).not.toHaveBeenCalled();
  });

  test("guarda los cambios y vuelve", async () => {
    const utils = await abrir();
    await fireEvent.changeText(utils.getByPlaceholderText("Nombre"), "Anita");
    await fireEvent.press(utils.getByTestId("button-Guardar cambios"));
    expect(updateCurrentUser).toHaveBeenCalledWith({
      nombre: "Anita",
      apellido: "Gómez",
      nombreUsuario: "anagomez",
      fotoUrl: "https://foto.test/ana.jpg",
    });
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(appAlert).toHaveBeenCalledWith(
      "Perfil actualizado",
      "La información del perfil se actualizó correctamente."
    );
  });

  test("no vuelve si falla el guardado", async () => {
    updateCurrentUser.mockRejectedValue(new Error("El usuario ya existe"));
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("button-Guardar cambios"));
    expect(await utils.findByText("El usuario ya existe")).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

describe("foto de perfil", () => {
  const eleccion = {
    canceled: false,
    assets: [{ uri: "file:///nueva.png", mimeType: "image/png" }],
  };

  test("sube la foto elegida", async () => {
    ImagePicker.launchImageLibraryAsync.mockResolvedValue(eleccion);
    uploadProfilePhoto.mockResolvedValue({
      fotoUrl: "https://foto.test/nueva.png",
      message: "Foto actualizada",
    });
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("button-Cambiar foto"));
    expect(await utils.findByText("Foto actualizada")).toBeTruthy();
    expect(uploadProfilePhoto).toHaveBeenCalledWith({
      uri: "file:///nueva.png",
      mimeType: "image/png",
      fileName: "perfil.png",
      file: undefined,
    });
    expect(mockAvatar.imageUrl).toBe("https://foto.test/nueva.png");
  });

  test("conserva la foto si se cancela", async () => {
    ImagePicker.launchImageLibraryAsync.mockResolvedValue({ canceled: true });
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("button-Cambiar foto"));
    expect(uploadProfilePhoto).not.toHaveBeenCalled();
    expect(mockAvatar.imageUrl).toBe(perfil.fotoUrl);
  });

  test("conserva la foto si falla la subida", async () => {
    ImagePicker.launchImageLibraryAsync.mockResolvedValue(eleccion);
    uploadProfilePhoto.mockRejectedValue(new Error("La imagen es muy grande"));
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("button-Cambiar foto"));
    expect(await utils.findByText("La imagen es muy grande")).toBeTruthy();
    expect(mockAvatar.imageUrl).toBe(perfil.fotoUrl);
  });

  async function eliminarFoto() {
    const utils = await abrir();
    await fireEvent.press(utils.getByLabelText("Eliminar foto de perfil"));
    expect(updateCurrentUser).not.toHaveBeenCalled();
    const botones = appAlert.mock.calls.at(-1)[2];
    await act(async () => {
      await botones.find(({ text }) => text === "Eliminar").onPress();
    });
    expect(updateCurrentUser).toHaveBeenCalledWith(
      expect.objectContaining({ fotoUrl: null })
    );
    return utils;
  }

  test("elimina la foto después de confirmar", async () => {
    const utils = await eliminarFoto();
    expect(utils.getByText("La foto de perfil se eliminó correctamente.")).toBeTruthy();
    expect(mockAvatar.imageUrl).toBeNull();
    expect(utils.queryByLabelText("Eliminar foto de perfil")).toBeNull();
  });

  test("conserva la foto si no se pudo eliminar", async () => {
    updateCurrentUser.mockRejectedValue(new Error("Sin servicio"));
    const utils = await eliminarFoto();
    expect(utils.getByText("Sin servicio")).toBeTruthy();
    expect(mockAvatar.imageUrl).toBe(perfil.fotoUrl);
  });
});

describe("eliminar la cuenta", () => {
  test("pide la contraseña y una confirmación", async () => {
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("delete-account-button"));
    await fireEvent.press(await utils.findByTestId("confirm-password-delete-button"));
    expect(await utils.findByText("Debés ingresar tu contraseña.")).toBeTruthy();
    expect(verifyPassword).not.toHaveBeenCalled();

    await fireEvent.changeText(utils.getByPlaceholderText("Contraseña"), "Clave123!");
    await fireEvent.press(utils.getByTestId("confirm-password-delete-button"));
    expect(verifyPassword).toHaveBeenCalledWith("Clave123!");
    expect(deleteCurrentUser).not.toHaveBeenCalled();

    await fireEvent.press(await utils.findByTestId("confirm-delete-account-button"));
    expect(deleteCurrentUser).toHaveBeenCalledWith("Clave123!");
    await waitFor(() => expect(mockLogout).toHaveBeenCalled());
  });

  test("no avanza con una contraseña incorrecta", async () => {
    verifyPassword.mockRejectedValue(new Error("Contraseña incorrecta"));
    const utils = await abrir();
    await fireEvent.press(utils.getByTestId("delete-account-button"));
    await fireEvent.changeText(await utils.findByPlaceholderText("Contraseña"), "otra");
    await fireEvent.press(utils.getByTestId("confirm-password-delete-button"));
    expect(await utils.findByText("Contraseña incorrecta")).toBeTruthy();
    expect(utils.queryByTestId("confirm-delete-account-button")).toBeNull();
  });

  test.each(["google", "facebook"])(
    "con %s solo pide la confirmación",
    async (proveedorAutenticacion) => {
      const utils = await abrir({ proveedorAutenticacion });
      await fireEvent.press(utils.getByTestId("delete-account-button"));
      expect(utils.queryByPlaceholderText("Contraseña")).toBeNull();
      await fireEvent.press(await utils.findByTestId("confirm-delete-account-button"));
      expect(deleteCurrentUser).toHaveBeenCalledWith(null);
      await waitFor(() => expect(mockLogout).toHaveBeenCalled());
    }
  );

  test("permite cancelar la eliminación", async () => {
    const utils = await abrir({ proveedorAutenticacion: "google" });
    await fireEvent.press(utils.getByTestId("delete-account-button"));
    await fireEvent.press(await utils.findByTestId("cancel-delete-account-button"));
    expect(utils.queryByTestId("confirm-delete-account-button")).toBeNull();
    expect(deleteCurrentUser).not.toHaveBeenCalled();
  });

  test("avisa el motivo si no se pudo eliminar la cuenta", async () => {
    deleteCurrentUser.mockRejectedValue(new Error("Tenés viajes activos"));
    const utils = await abrir({ proveedorAutenticacion: "google" });
    await fireEvent.press(utils.getByTestId("delete-account-button"));
    await fireEvent.press(await utils.findByTestId("confirm-delete-account-button"));
    await waitFor(() =>
      expect(appAlert).toHaveBeenCalledWith(
        "No se pudo eliminar la cuenta",
        "Tenés viajes activos"
      )
    );
    expect(mockLogout).not.toHaveBeenCalled();
  });
});