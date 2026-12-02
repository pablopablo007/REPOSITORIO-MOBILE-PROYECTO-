import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import RegistroUsuario from './RegistroUsuario';

describe('RegistroUsuario', () => {
  it('Prueba 1: Verificar que aparece el título "Registro de Usuario"', async () => {
    const { getByText } = await render(<RegistroUsuario />);
    expect(getByText('Registro de Usuario')).toBeTruthy();
  });

  it('Prueba 2: Verificar que existe el campo con placeholder "Ingrese su nombre"', async () => {
    const { getByPlaceholderText } = await render(<RegistroUsuario />);
    expect(getByPlaceholderText('Ingrese su nombre')).toBeTruthy();
  });

  it('Prueba 3: Verificar que el botón "Registrar" está presente en pantalla', async () => {
    const { getByText } = await render(<RegistroUsuario />);
    expect(getByText('Registrar')).toBeTruthy();
  });

  it('Prueba 4: Simular escritura en el campo nombre usando fireEvent.changeText()', async () => {
    const { getByPlaceholderText } = await render(<RegistroUsuario />);
    const inputNombre = getByPlaceholderText('Ingrese su nombre');
    
    await fireEvent.changeText(inputNombre, 'Juan Pérez');
    
    // Verificamos que el valor cambió
    expect(inputNombre.props.value).toBe('Juan Pérez');
  });

  it('Prueba 5: Simular presión del botón usando fireEvent.press() sobre "Registrar" y verificar que aparece el texto "Usuario registrado correctamente"', async () => {
    const { getByText } = await render(<RegistroUsuario />);
    
    const botonRegistrar = getByText('Registrar');
    await fireEvent.press(botonRegistrar);
    
    expect(getByText('Usuario registrado correctamente')).toBeTruthy();
  });
});
